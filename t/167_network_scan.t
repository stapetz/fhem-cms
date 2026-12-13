use strict;
use warnings;
use File::Path qw(make_path);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::PP ();
use MIME::Base64 qw(decode_base64 encode_base64);
use Time::HiRes ();
use Test::More;

our (%attr, %defs, %data, %FHEMCMS_NETWORK_SCAN_JOBS, $readingFnAttributes,
    $FHEMCMS_NETWORK_DNS_LOOKUP_TIMEOUT, $FHEMCMS_NETWORK_DNS_BUDGET);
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
    connectionType => 'unknown',parentMac => ''}), undef, 'saves manual router metadata to the shared inventory');
is($update_device->({mac => 'AA:BB:CC:DD:EE:02',customName => 'FHEM-Server',role => 'server',
    connectionType => 'wlan',parentMac => 'AA:BB:CC:DD:EE:01'}), undef,
    'saves a device name, role and confirmed WLAN parent in the shared inventory');
my $edited = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($edited->{devices}{'AA:BB:CC:DD:EE:01'}{customName}, 'FRITZ!Box', 'shows the manually assigned name');
is($edited->{devices}{'AA:BB:CC:DD:EE:01'}{role}, 'gateway', 'shows the manually assigned gateway role');
is($edited->{devices}{'AA:BB:CC:DD:EE:02'}{parentMac}, 'AA:BB:CC:DD:EE:01', 'persists the selected parent');
like($update_device->({mac => 'AA:BB:CC:DD:EE:01',customName => '',role => 'gateway',
    connectionType => 'lan',parentMac => 'AA:BB:CC:DD:EE:02'}), qr/Zyklen/,
    'rejects cyclic parent assignments');
like($update_device->({mac => 'AA:BB:CC:DD:EE:02',customName => '',role => 'server',
    connectionType => 'lan',parentMac => 'AA:BB:CC:DD:EE:99'}), qr/nicht im Inventar/,
    'rejects a parent that is not in this CMS inventory');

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

is(FHEMCMS_Set($hash, 'CMS', 'scanNetwork', 'draft', 'map-draft'), undef,
    'starts a manual scan using the saved draft widget CIDR');
my $explicitRequest = JSON::PP->new->decode(decode_base64($blockingCalls[-1][1]));
is($explicitRequest->{subnet}, '10.20.30.0/24', 'resolves the CIDR from the selected draft widget');
is($explicitRequest->{source}, 'draft', 'uses the draft config for the editor page');
FHEMCMS_NetworkScanCancel($hash);

done_testing();