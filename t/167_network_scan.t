use strict;
use warnings;
use File::Path qw(make_path);
use File::Spec;
use Encode ();
use File::Temp qw(tempdir);
use IO::Socket::INET;
use JSON::PP ();
use MIME::Base64 qw(decode_base64 encode_base64);
use Time::HiRes ();
use Test::More;

our (%attr, %defs, %data, %FHEMCMS_NETWORK_SCAN_JOBS, %FHEMCMS_NETWORK_PROBE_JOBS, $readingFnAttributes,
    $FHEMCMS_NETWORK_DNS_LOOKUP_TIMEOUT, $FHEMCMS_NETWORK_DNS_BUDGET, $FHEMCMS_NETWORK_PROBE_PORT_TIMEOUT);
my @blockingCalls;
my %readings;

sub Log3 { return; }
sub BlockingCall { push(@blockingCalls, [@_]); return {pid => 123}; }
sub readingsBeginUpdate { return; }
sub readingsBulkUpdate { my ($hash,$reading,$value) = @_; $readings{$hash->{NAME}}{$reading} = $value; }
sub readingsEndUpdate { return; }

require './FHEM/01_FHEMCMS.pm';

my $module = {};
FHEMCMS_Initialize($module);
unlike($module->{AttrList}, qr/networkScanSubnet/, 'does not expose the widget CIDR as a device attribute');
my $root = tempdir(CLEANUP => 1);
my $dataDir = File::Spec->catdir($root, 'fhem-cms-data', 'CMS');
make_path($dataDir);
$attr{global}{modpath} = $root;
my $hash = {NAME => 'CMS', TYPE => 'FHEMCMS'};
$defs{CMS} = $hash;
my $json = JSON::PP->new->utf8->canonical;

sub config_for {
    my ($widget) = @_;
    return {schemaVersion => 5, settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'network', title => 'Network', widgets => [$widget]}]};
}
my $liveConfig = config_for({id => 'map-live',type => 'network-map',subnet => '192.168.178.0/24',
    grid => {col => 1, row => 2, w => 8, h => 7}});
is(FHEMCMS_ValidateConfig($liveConfig, 5), undef, 'validates the live Network-Map test config as schema 5');
open(my $liveFile, '>:raw', File::Spec->catfile($dataDir, 'config.json')) or die "Cannot write live fixture: $!";
print {$liveFile} $json->encode($liveConfig);
close($liveFile) or die "Cannot close live fixture: $!";
my $draftConfig = config_for({id => 'map-draft',type => 'network-map',subnet => '10.20.30.0/24',
    grid => {col => 1, row => 2, w => 8, h => 7}});
is(FHEMCMS_ValidateConfig($draftConfig, 5), undef, 'validates the draft Network-Map test config as schema 5');
open(my $draftFile, '>:raw', File::Spec->catfile($dataDir, 'draft.json')) or die "Cannot write draft fixture: $!";
print {$draftFile} $json->encode($draftConfig);
close($draftFile) or die "Cannot close draft fixture: $!";

my ($valid24, $valid24Error) = FHEMCMS_NetworkScanSubnetInfo('192.168.178.0/24');
is($valid24Error, undef, 'accepts a private /24 scope');
is($valid24->{prefix}, 24, 'parses the configured /24 prefix');
my ($valid30, $valid30Error) = FHEMCMS_NetworkScanSubnetInfo('10.0.0.0/30');
is($valid30Error, undef, 'accepts a smaller private scope');
is($valid30->{prefix}, 30, 'parses the configured /30 prefix');
like(FHEMCMS_NetworkSubnetError('8.8.8.0/24'), qr/RFC1918/, 'rejects public address ranges');
like(FHEMCMS_NetworkSubnetError('192.168.0.0/23'), qr/\/24 bis \/30/, 'rejects ranges larger than /24');
like(FHEMCMS_NetworkSubnetError('192.168.1.5/24'), qr/ausgerichtete Netzwerkadresse/, 'requires a canonical network address');

my $arp = <<'ARP';
IP address       HW type     Flags       HW address            Mask     Device
192.168.178.2    0x1         0x2         aa:bb:cc:dd:ee:02     *        eth0
192.168.178.3    0x1         0x0         aa:bb:cc:dd:ee:03     *        eth0
192.168.179.4    0x1         0x2         aa:bb:cc:dd:ee:04     *        eth0
192.168.178.255  0x1         0x2         aa:bb:cc:dd:ee:ff     *        eth0
192.168.178.5    0x1         0x2         00:00:00:00:00:00     *        eth0
ARP
my ($neighbors, $arpError) = FHEMCMS_NetworkScanParseArp($arp, '192.168.178.0/24');
is($arpError, undef, 'parses the local ARP table fixture');
is_deeply([map { $_->{ip} } @{$neighbors}], ['192.168.178.2'],
    'keeps only reachable unicast neighbors within the configured subnet');
is($neighbors->[0]{mac}, 'AA:BB:CC:DD:EE:02', 'normalizes MAC address case');

my $dnsCalls = 0;
{
    no warnings qw(redefine once);
    local *FHEMCMS_NetworkScanGetHostByAddr = sub { $dnsCalls++; return 'Fritz.Box.'; };
    is(FHEMCMS_NetworkScanResolveHostname('192.168.178.1', '192.168.178.0/24'), 'fritz.box',
        'normalizes a valid reverse-DNS hostname');
    ok(!defined(FHEMCMS_NetworkScanResolveHostname('192.168.179.1', '192.168.178.0/24')),
        'does not resolve addresses outside the approved CIDR');
    is($dnsCalls, 1, 'out-of-scope addresses never reach the resolver');
}
{
    no warnings qw(redefine once);
    local *FHEMCMS_NetworkScanGetHostByAddr = sub { return 'bad hostname'; };
    ok(!defined(FHEMCMS_NetworkScanResolveHostname('192.168.178.1', '192.168.178.0/24')),
        'rejects malformed reverse-DNS names');
}
{
    no warnings qw(redefine once);
    local $FHEMCMS_NETWORK_DNS_LOOKUP_TIMEOUT = 0.01;
    local *FHEMCMS_NetworkScanGetHostByAddr = sub {
        Time::HiRes::sleep(0.05);
        return 'late.fritz.box';
    };
    ok(!defined(FHEMCMS_NetworkScanResolveHostname('192.168.178.1', '192.168.178.0/24')),
        'treats a slow resolver as an unknown hostname');
}
{
    no warnings qw(redefine once);
    local *FHEMCMS_NetworkScanProbe = sub {
        return ([{mac => 'AA:BB:CC:DD:EE:01',ip => '192.168.178.1'}], undef);
    };
    local *FHEMCMS_NetworkScanGetHostByAddr = sub { return 'Fritz.Box.'; };
    my $request = encode_base64($json->encode({name => 'CMS', token => 'a' x 64,
        subnet => '192.168.178.0/24'}), '');
    my $worker = JSON::PP->new->decode(decode_base64(FHEMCMS_NetworkScanWorker($request)));
    is($worker->{devices}[0]{hostname}, 'fritz.box', 'resolves ARP discoveries in the worker');
    ok($worker->{devices}[0]{hostnameLookupAttempted}, 'marks the bounded reverse-DNS attempt');
}

my $emptyMap = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($emptyMap->{status}, 'idle', 'an unscanned device reports idle');
ok(!$emptyMap->{scanConfigured}, 'scan remains unavailable without an explicit subnet');
like(FHEMCMS_Set($hash, 'CMS', 'scanNetwork'), qr/live\|draft und eine Widget-ID/,
    'requires a source and widget ID instead of a raw CIDR');
like(FHEMCMS_Set($hash, 'CMS', 'scanNetwork', 'live', 'missing-map'), qr/Network-Map-Widget/,
    'rejects a widget ID not present in the selected stored configuration');

is(FHEMCMS_Set($hash, 'CMS', 'scanNetwork', 'live', 'map-live'), undef,
    'starts a manual background scan using the saved live widget CIDR');
is(scalar(@blockingCalls), 1, 'starts exactly one worker');
is($blockingCalls[0][0], 'FHEMCMS_NetworkScanWorker', 'uses the dedicated background worker');
is($blockingCalls[0][3], 45, 'bounds the worker lifetime');
my $liveRequest = JSON::PP->new->decode(decode_base64($blockingCalls[0][1]));
is($liveRequest->{subnet}, '192.168.178.0/24', 'resolves the CIDR from the live widget config');
is($liveRequest->{source}, 'live', 'uses the live config for the live page');
my $running = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($running->{status}, 'running', 'exposes the running state to the map');
ok($running->{scanConfigured}, 'exposes the explicit scan scope state');
is(FHEMCMS_Set($hash, 'CMS', 'scanNetwork', 'live', 'map-live'), undef,
    'repeated start does not create another concurrent worker');
is(scalar(@blockingCalls), 1, 'keeps at most one scan per CMS device');

my $job = $FHEMCMS_NETWORK_SCAN_JOBS{CMS};
my $result = encode_base64(JSON::PP->new->utf8->encode({
    name => 'CMS', token => $job->{token}, subnet => $job->{subnet}, scanDurationSec => 1.25,
    devices => [
        {mac => 'AA:BB:CC:DD:EE:01',ip => '192.168.178.1',hostname => 'fritz.box',hostnameLookupAttempted => 1},
        {mac => 'AA:BB:CC:DD:EE:02',ip => '192.168.178.2',hostname => 'fritz.box',hostnameLookupAttempted => 1},
    ],
}), '');
FHEMCMS_NetworkScanDone($result);
my $complete = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($complete->{status}, 'done', 'publishes a completed scan');
is($complete->{meta}{subnet}, '192.168.178.0/24', 'persists the selected scope');
is($complete->{devices}{'AA:BB:CC:DD:EE:02'}{state}, 'online', 'returns a discovered neighbor to the map');
is($complete->{devices}{'AA:BB:CC:DD:EE:02'}{hostname}, 'fritz.box', 'persists the resolved hostname');
is($complete->{devices}{'AA:BB:CC:DD:EE:02'}{hostnameSource}, 'reverse-dns', 'records the hostname source');
like($complete->{devices}{'AA:BB:CC:DD:EE:02'}{hostnameLastResolved}, qr/\A\d{4}-\d\d-\d\d /,
    'records when the hostname was resolved');
my $update_device = sub {
    my ($device) = @_;
    return FHEMCMS_Set($hash, 'CMS', 'updateNetworkDevice', encode_base64($json->encode($device), ''));
};
is($update_device->({mac => 'AA:BB:CC:DD:EE:01',customName => 'FRITZ!Box',role => 'gateway',
    connectionType => 'unknown',parentMac => '',services => [{id => 'fhem-web',name => 'FHEM Web',
    url => 'https://fhem.example/fhem',openMode => 'tab',confirmed => JSON::PP::true}]}), undef,
    'saves manual router metadata and a user-confirmed service URL');
is($update_device->({mac => 'AA:BB:CC:DD:EE:01',customName => 'FRITZ!Box',role => 'gateway',
    connectionType => 'unknown',parentMac => ''}), undef, 'saves later metadata without a services field');
is($update_device->({mac => 'AA:BB:CC:DD:EE:02',customName => 'FHEM-Server',role => 'server',
    connectionType => 'wlan',parentMac => 'AA:BB:CC:DD:EE:01'}), undef,
    'saves a device name, role and confirmed WLAN parent in the shared inventory');
my $edited = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($edited->{devices}{'AA:BB:CC:DD:EE:01'}{customName}, 'FRITZ!Box', 'shows the manually assigned name');
is($edited->{devices}{'AA:BB:CC:DD:EE:01'}{role}, 'gateway', 'shows the manually assigned gateway role');
is($edited->{devices}{'AA:BB:CC:DD:EE:01'}{services}[0]{url}, 'https://fhem.example/fhem',
    'preserves confirmed services when a metadata update omits the services field');
is($edited->{devices}{'AA:BB:CC:DD:EE:02'}{parentMac}, 'AA:BB:CC:DD:EE:01', 'persists the selected parent');
like($update_device->({mac => 'AA:BB:CC:DD:EE:01',customName => '',role => 'gateway',
    connectionType => 'lan',parentMac => 'AA:BB:CC:DD:EE:02'}), qr/Zyklen/,
    'rejects cyclic parent assignments');
like($update_device->({mac => 'AA:BB:CC:DD:EE:02',customName => '',role => 'server',
    connectionType => 'lan',parentMac => 'AA:BB:CC:DD:EE:99'}), qr/nicht im Inventar/,
    'rejects a parent that is not in this CMS inventory');
like($update_device->({mac => 'AA:BB:CC:DD:EE:01',customName => '',role => 'gateway',
    connectionType => 'unknown',parentMac => '',services => [{id => 'unsafe',name => 'Unsafe',
    url => 'javascript:alert(1)',openMode => 'tab',confirmed => JSON::PP::true}]}), qr/Nur explizite HTTP- oder HTTPS-URLs/,
    'rejects non-HTTP service URLs');
like($update_device->({mac => 'AA:BB:CC:DD:EE:01',customName => '',role => 'gateway',
    connectionType => 'unknown',parentMac => '',services => [{id => 'query',name => 'Query URL',
    url => 'https://fhem.example/fhem?token=value',openMode => 'tab',confirmed => JSON::PP::true}]}),
    qr/Ungueltige Dienst-URL/, 'rejects query strings in manual service URLs');

is(FHEMCMS_Set($hash, 'CMS', 'scanNetwork', 'live', 'map-live'), undef,
    'starts another scan without changing the saved live widget scope');
my $rescanJob = $FHEMCMS_NETWORK_SCAN_JOBS{CMS};
my $rescan = encode_base64($json->encode({name => 'CMS', token => $rescanJob->{token},
    subnet => $rescanJob->{subnet},scanDurationSec => 0.5,
    devices => [{mac => 'AA:BB:CC:DD:EE:01',ip => '192.168.178.1'},
        {mac => 'AA:BB:CC:DD:EE:02',ip => '192.168.178.2'}]}), '');
FHEMCMS_NetworkScanDone($rescan);
my $rescanned = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($rescanned->{devices}{'AA:BB:CC:DD:EE:01'}{customName}, 'FRITZ!Box',
    'preserves manual names across future scans');
is($rescanned->{devices}{'AA:BB:CC:DD:EE:01'}{role}, 'gateway',
    'preserves manual router roles across future scans');
is($rescanned->{devices}{'AA:BB:CC:DD:EE:02'}{connectionType}, 'wlan',
    'preserves manual WLAN type across future scans');
is($rescanned->{devices}{'AA:BB:CC:DD:EE:02'}{parentMac}, 'AA:BB:CC:DD:EE:01',
    'preserves the manually selected parent across future scans');
ok(-f File::Spec->catfile($root, 'fhem-cms-data', 'CMS', 'network.json'), 'atomically persists the network inventory');
is($readings{CMS}{netDevicesOnline}, 2, 'updates the compact online summary reading');

my $probe_request = sub {
    my ($request) = @_;
    return FHEMCMS_Set($hash, 'CMS', 'probeNetworkServices', encode_base64($json->encode($request), ''));
};
my $serverMac = 'AA:BB:CC:DD:EE:02';
my $callsBeforeProbe = scalar(@blockingCalls);
like(FHEMCMS_Set($hash, 'CMS', 'probeNetworkServices'), qr/kodierten Datensatz/,
    'web UI detection requires one encoded request');
like($probe_request->({mac => 'bad'}), qr/MAC-Adresse/, 'web UI detection rejects malformed MAC addresses');
like($probe_request->({mac => 'AA:BB:CC:DD:EE:99'}), qr/nicht im Inventar/,
    'web UI detection only accepts a stored inventory device');
like($probe_request->({mac => $serverMac, host => '192.168.178.9'}), qr/unbekannte Felder/,
    'web UI detection never accepts a caller-supplied target address');
like($probe_request->({mac => $serverMac, ports => [0]}), qr/Port/, 'rejects port 0');
like($probe_request->({mac => $serverMac, ports => [70000]}), qr/Port/, 'rejects ports above 65535');
like($probe_request->({mac => $serverMac, ports => [80, 80]}), qr/Port/, 'rejects duplicate ports');
like($probe_request->({mac => $serverMac, ports => [1 .. 13]}), qr/1 bis 12 Ports/, 'bounds the port list');
like($probe_request->({mac => $serverMac, url => 'http://192.168.178.9:8080/'}), qr/dieses Geraets/,
    'rejects a probe URL that points to another host');
like($probe_request->({mac => $serverMac, url => 'http://fritz.box/'}), qr/dieses Geraets/,
    'rejects a probe URL with a hostname instead of the stored IPv4 address');
like($probe_request->({mac => $serverMac, url => 'http://192.168.178.2/?next=http://10.0.0.1'}), qr/dieses Geraets/,
    'rejects a probe URL with a query string');
like($probe_request->({mac => $serverMac, url => "http://192.168.178.2/a\r\nHost: evil"}), qr/dieses Geraets/,
    'rejects control characters that could split the probe request');
is(scalar(@blockingCalls), $callsBeforeProbe, 'rejected web UI detections never start a worker');
ok(!exists(JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'))->{probe}),
    'the inventory reports no detection state before the first accepted request');
ok(!FHEMCMS_NetworkProbePrivateIp('8.8.8.8') && !FHEMCMS_NetworkProbePrivateIp('127.0.0.1')
    && !FHEMCMS_NetworkProbePrivateIp('169.254.169.254') && !FHEMCMS_NetworkProbePrivateIp('192.168.1.256')
    && FHEMCMS_NetworkProbePrivateIp('172.16.0.5'), 'only RFC1918 IPv4 addresses are probe targets');

is($update_device->({mac => $serverMac,customName => 'FHEM-Server',role => 'server',
    connectionType => 'wlan',parentMac => 'AA:BB:CC:DD:EE:01',services => [{id => 'manual-web',name => 'Mein Web',
    url => 'http://192.168.178.2/',openMode => 'modal',confirmed => JSON::PP::true}]}), undef,
    'stores a manual service before detection');
is($probe_request->({mac => lc($serverMac)}), undef, 'starts web UI detection for one stored device');
is(scalar(@blockingCalls), $callsBeforeProbe + 1, 'starts exactly one detection worker');
is($blockingCalls[-1][0], 'FHEMCMS_NetworkProbeWorker', 'uses the dedicated detection worker');
is($blockingCalls[-1][2], 'FHEMCMS_NetworkProbeDone', 'finishes in the non-blocking completion handler');
is($blockingCalls[-1][3], 90, 'bounds the detection worker lifetime');
my $probeArg = $blockingCalls[-1][1];
my $probeTargets = JSON::PP->new->decode(decode_base64($probeArg));
is($probeTargets->{ip}, '192.168.178.2', 'takes the target IPv4 address from the stored inventory');
is_deeply($probeTargets->{ports}, [80, 443, 3000, 5000, 5001, 8006, 8080, 8081, 8083, 8123, 8443, 9000],
    'uses the bounded default port list without explicit ports');
my $probing = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($probing->{probe}{status}, 'running', 'exposes the running detection');
is($probing->{probe}{mac}, $serverMac, 'names the device under detection');
like($probe_request->({mac => $serverMac}), qr/laeuft bereits/, 'allows one detection per CMS device at a time');
is(scalar(@blockingCalls), $callsBeforeProbe + 1, 'a concurrent request does not start another worker');

my @helperCalls;
{
    no warnings qw(redefine once);
    local $FHEMCMS_NETWORK_PROBE_PORT_TIMEOUT = 0.2;
    local *FHEMCMS::NetworkHttpProbe::probe_http_services = sub {
        my ($ip, $ports, $timeout) = @_;
        push(@helperCalls, [$ip, @{$ports}, $timeout]);
        Time::HiRes::sleep(2) if ($ports->[0] == 9000);
        return [{name => "K\xc3\xbcche\x00 \xe2\x80\xaeWeb" . ('x' x 80), appType => 'shelly', serverSoftware => "nginx\r\nX: 1",
            url => 'http://192.168.178.2:80', embeddable => \0, faviconUrl => 'https://tracker.example/pixel.ico'}]
            if ($ports->[0] == 80);
        return [{name => '', appType => 'Bad Type!', serverSoftware => '', url => 'https://192.168.178.2:8443',
            embeddable => \1, faviconUrl => 'https://192.168.178.2:8443/static/icon.png?v=2'}]
            if ($ports->[0] == 8443);
        return [{name => 'Elsewhere', url => 'http://192.168.178.77:8083', embeddable => \1}] if ($ports->[0] == 8083);
        return [];
    };
    my $worker = JSON::PP->new->utf8->decode(decode_base64(FHEMCMS_NetworkProbeWorker($probeArg)));
    is(scalar(@helperCalls), 12, 'probes every requested port separately');
    is_deeply($helperCalls[0], ['192.168.178.2', 80, 1.5], 'calls the HTTP helper with the stored IP and a 1.5 s timeout');
    is(scalar(@{$worker->{services}}), 2, 'keeps results on this device and survives one hanging port');
    is($worker->{services}[0]{name}, "K\x{fc}che Web" . ('x' x 55),
        'decodes, strips control characters from and bounds an untrusted page title');
    is($worker->{services}[0]{serverSoftware}, 'nginx X: 1', 'neutralizes line breaks in the server header');
    ok(!$worker->{services}[0]{embeddable} && JSON::PP::is_bool($worker->{services}[0]{embeddable}),
        'reports a blocked embedding as a JSON boolean');
    ok(!exists($worker->{services}[0]{faviconUrl}), 'drops a favicon URL on a foreign host');
    is($worker->{services}[1]{name}, 'HTTPS (8443)', 'falls back to a neutral name without a title');
    is($worker->{services}[1]{appType}, 'web', 'replaces a malformed application type');
    is($worker->{services}[1]{faviconUrl}, 'https://192.168.178.2:8443/static/icon.png?v=2',
        'keeps a favicon URL on the probed origin');
    FHEMCMS_NetworkProbeDone(encode_base64(JSON::PP->new->utf8->encode($worker), ''));
}
is(length(Encode::encode('UTF-16LE', FHEMCMS_NetworkProbeText("\xf0\x9f\x8f\xa0" x 70, 64))), 128,
    'bounds titles to the 64 UTF-16 units accepted by the browser validators');
is(FHEMCMS_NetworkProbeText("Caf\xe9 \xfcber", 64), "Caf\x{e9} \x{fc}ber", 'falls back to Latin-1 for non-UTF-8 titles');
my $probed = JSON::PP->new->utf8->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($probed->{probe}{status}, 'done', 'publishes the finished detection');
is($probed->{probe}{found}, 2, 'reports the number of detected web UIs');
is($probed->{probe}{added}, 1, 'reports only the newly added services');
my $probedServices = $probed->{devices}{$serverMac}{services};
is(scalar(@{$probedServices}), 2, 'merges a detection into the matching manual entry instead of duplicating it');
is_deeply([@{$probedServices->[0]}{qw(id name url openMode)}], ['manual-web','Mein Web','http://192.168.178.2/','modal'],
    'never overwrites the name, URL or start mode of an existing entry');
ok(JSON::PP::is_bool($probedServices->[0]{embeddable}) && !$probedServices->[0]{embeddable}
    && $probedServices->[0]{appType} eq 'shelly', 'adds detected metadata to the existing entry');
is_deeply([@{$probedServices->[1]}{qw(id name url openMode)}],
    ['tcp_8443','HTTPS (8443)','https://192.168.178.2:8443','smart'],
    'stores a new evidence-free detection with the smart start mode');
ok(!exists($probedServices->[1]{appType}), 'does not label an unknown web UI as web');
ok($probedServices->[1]{confirmed} && $probedServices->[1]{embeddable}, 'stores a new detection as confirmed and embeddable');
is($probed->{devices}{'AA:BB:CC:DD:EE:01'}{services}[0]{url}, 'https://fhem.example/fhem',
    'leaves the services of other devices untouched');

$probedServices->[1]{openMode} = 'tab';
$probedServices->[1]{name} = 'UniFi';
is($update_device->({mac => $serverMac,customName => 'FHEM-Server',role => 'server',connectionType => 'wlan',
    parentMac => 'AA:BB:CC:DD:EE:01',services => $probedServices}), undef,
    'accepts detected services with metadata in a later manual save');
is($probe_request->({mac => $serverMac, ports => [8443], url => 'http://192.168.178.2:8080/admin'}), undef,
    'starts a repeated detection with explicit ports and a URL on the device');
my $repeatArg = $blockingCalls[-1][1];
my (@repeatPorts, @repeatUrls);
{
    no warnings qw(redefine once);
    local *FHEMCMS::NetworkHttpProbe::probe_http_services = sub {
        push(@repeatPorts, @{$_[1]});
        return [{name => 'UniFi Network', appType => 'unifi', url => 'https://192.168.178.2:8443', embeddable => \0}];
    };
    local *FHEMCMS::NetworkHttpProbe::probe_single_url = sub {
        push(@repeatUrls, [@_]);
        return {name => 'Admin', appType => 'web', url => 'http://192.168.178.2:8080/admin', embeddable => \1};
    };
    FHEMCMS_NetworkProbeDone(FHEMCMS_NetworkProbeWorker($repeatArg));
}
is_deeply(\@repeatPorts, [8443], 'probes only the explicitly requested ports');
is_deeply(\@repeatUrls, [['http://192.168.178.2:8080/admin', 1.5]], 'probes the explicit device URL once');
my $repeated = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
my $repeatedServices = $repeated->{devices}{$serverMac}{services};
is(scalar(@{$repeatedServices}), 3, 'a repeated detection adds only the new URL');
is_deeply([@{$repeatedServices->[1]}{qw(id name openMode appType)}], ['tcp_8443','UniFi','tab','unifi'],
    'a repeated detection keeps user edits and refreshes metadata');
ok(!$repeatedServices->[1]{embeddable}, 'a repeated detection refreshes the embedding flag');
is_deeply([@{$repeatedServices->[2]}{qw(id url openMode)}], ['tcp_8080','http://192.168.178.2:8080/admin','smart'],
    'adds the explicitly probed URL as a smart service');
is($repeated->{probe}{added}, 1, 'counts only the additional service');

is($probe_request->({mac => $serverMac, url => 'http://192.168.178.2:8080/admin'}), undef,
    'starts a URL-only detection');
is_deeply(JSON::PP->new->decode(decode_base64($blockingCalls[-1][1]))->{ports}, [],
    'a URL-only detection does not add the default ports');
my $foreign = JSON::PP->new->decode(decode_base64($blockingCalls[-1][1]));
FHEMCMS_NetworkProbeDone(encode_base64($json->encode({name => 'CMS', token => $foreign->{token}, mac => $serverMac,
    ip => '192.168.178.2', services => [{name => 'Foreign', url => 'http://192.168.178.77:80', appType => 'web',
        embeddable => JSON::PP::true}]}), ''));
my $rejected = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($rejected->{probe}{status}, 'error', 'rejects a worker result for another host');
is(scalar(@{$rejected->{devices}{$serverMac}{services}}), 3, 'a rejected result does not change the inventory');
is($probe_request->({mac => $serverMac, ports => [80]}), undef, 'a failed detection can be repeated');
FHEMCMS_NetworkProbeAbort($blockingCalls[-1][1]);
like(JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'))->{probe}{error}, qr/Zeitlimit/,
    'reports a worker timeout');

like($update_device->({mac => $serverMac,customName => '',role => 'server',connectionType => 'unknown',parentMac => '',
    services => [{id => 'x',name => 'X',url => 'http://192.168.178.2/',openMode => 'smart',
        confirmed => JSON::PP::true,embeddable => 'no'}]}), qr/Dienst-Metadaten/,
    'rejects a non-boolean embedding flag');
like($update_device->({mac => $serverMac,customName => '',role => 'server',connectionType => 'unknown',parentMac => '',
    services => [{id => 'x',name => 'X',url => 'http://192.168.178.2/',openMode => 'smart',
        confirmed => JSON::PP::true,faviconUrl => 'javascript:alert(1)'}]}), qr/Dienst-Metadaten/,
    'rejects a non-HTTP favicon URL');
like($update_device->({mac => $serverMac,customName => '',role => 'server',connectionType => 'unknown',parentMac => '',
    services => [{id => 'x',name => 'X',url => 'http://192.168.178.2/',openMode => 'smart',
        confirmed => JSON::PP::true,customUrl => 'http://192.168.178.2/'}]}), qr/Ungueltiger Diensteintrag/,
    'rejects service fields outside the documented schema');
like($update_device->({mac => $serverMac,customName => '',role => 'server',connectionType => 'unknown',parentMac => '',
    services => [{id => 'x',name => 'X',url => 'http://192.168.178.2/',openMode => 'auto',
        confirmed => JSON::PP::true}]}), qr/Startmodus/, 'rejects unknown start modes');

{
    my $listener = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 2, ReuseAddr => 1)
        or die "Cannot open loopback fixture: $!";
    my $port = $listener->sockport();
    my $pid = fork();
    die "Cannot fork loopback fixture: $!" if (!defined($pid));
    if (!$pid) {
        local $SIG{ALRM} = sub { exit(0); };
        alarm(10);
        my $client = $listener->accept();
        my $request = '';
        $request .= $_ while (defined($_ = <$client>) && $_ !~ /\A\r?\n\z/);
        print {$client} "HTTP/1.0 200 OK\r\nServer: nginx/1.24.0\r\nX-Frame-Options: DENY\r\n"
            . "Content-Type: text/html; charset=utf-8\r\n\r\n"
            . "<html><head><title>K\xc3\xbcchen-Server | Login</title>"
            . "<link rel=\"icon\" href=\"/img/fav.png\"></head><body>ok</body></html>";
        close($client);
        exit(0);
    }
    close($listener);
    my $found = FHEMCMS::NetworkHttpProbe::probe_http_services('127.0.0.1', [$port], 1.5);
    waitpid($pid, 0);
    is(scalar(@{$found}), 1, 'the real HTTP helper detects a loopback fixture');
    my $service = FHEMCMS_NetworkProbeService($found->[0], '127.0.0.1');
    is($service->{name}, "K\x{fc}chen-Server", 'the real helper title is decoded as UTF-8 text');
    is($service->{url}, "http://127.0.0.1:$port", 'the real helper URL stays on the probed address');
    is($service->{serverSoftware}, 'nginx', 'the real helper reports the web server software');
    ok(JSON::PP::is_bool($service->{embeddable}) && !$service->{embeddable},
        'the real helper maps X-Frame-Options DENY to a non-embeddable service');
    is($service->{faviconUrl}, "http://127.0.0.1:$port/img/fav.png", 'the real helper favicon stays on the origin');
    my ($checked, $checkError) = FHEMCMS_NetworkProbeTargets('127.0.0.1', [$port], undef);
    like($checkError, qr/private IPv4/, 'the CMS worker itself never targets loopback');
}

is(FHEMCMS_Set($hash, 'CMS', 'scanNetwork', 'draft', 'map-draft'), undef,
    'starts a manual scan using the saved draft widget CIDR');
my $explicitRequest = JSON::PP->new->decode(decode_base64($blockingCalls[-1][1]));
is($explicitRequest->{subnet}, '10.20.30.0/24', 'resolves the CIDR from the selected draft widget');
is($explicitRequest->{source}, 'draft', 'uses the draft config for the editor page');
FHEMCMS_NetworkScanCancel($hash);

my $signatures = FHEMCMS::NetworkHttpProbe::_load_signatures();
my ($portOnlyApp) = FHEMCMS::NetworkHttpProbe::_match_signatures('', 'nginx/1.24', 'ok', 3000, $signatures);
is($portOnlyApp, 'web', 'port 3000 alone does not prove a Grafana service');
my ($npmApp) = FHEMCMS::NetworkHttpProbe::_match_signatures('Nginx Proxy Manager', 'nginx', 'login', 81, $signatures);
is($npmApp, 'npm', 'an explicit Nginx Proxy Manager title remains detectable');

my $mergeDevice = {ip=>'192.168.1.50', hostname=>'nginxproxymaster', services=>[
    {id=>'tcp_3000',name=>'nginxproxymaster',url=>'http://192.168.1.50:3000',openMode=>'smart',confirmed=>JSON::PP::true,appType=>'grafana'}
]};
my ($merged) = FHEMCMS_NetworkProbeMerge($mergeDevice, [
    {name=>'nginxproxymaster',url=>'http://192.168.1.50:3000',openMode=>'smart',appType=>'web',confirmed=>JSON::PP::true}
]);
ok(!exists($merged->[0]{appType}), 'an existing false Grafana port match is cleared on re-probe');

done_testing();