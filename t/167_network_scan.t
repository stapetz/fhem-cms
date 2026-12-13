use strict;
use warnings;
use File::Path qw(make_path);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::PP ();
use MIME::Base64 qw(encode_base64);
use Test::More;

our (%attr, %defs, %data, %FHEMCMS_NETWORK_SCAN_JOBS, $readingFnAttributes);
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
like($module->{AttrList}, qr/networkScanSubnet/, 'registers the explicit scan scope attribute');
my $root = tempdir(CLEANUP => 1);
make_path(File::Spec->catdir($root, 'fhem-cms-data', 'CMS'));
$attr{global}{modpath} = $root;
my $hash = {NAME => 'CMS', TYPE => 'FHEMCMS'};
$defs{CMS} = $hash;

is(FHEMCMS_NetworkScanSubnetError('192.168.178.0/24'), undef, 'accepts a private /24 scope');
is(FHEMCMS_NetworkScanSubnetError('10.0.0.0/30'), undef, 'accepts a smaller private scope');
like(FHEMCMS_NetworkScanSubnetError('8.8.8.0/24'), qr/Privatnetze/, 'rejects public address ranges');
like(FHEMCMS_NetworkScanSubnetError('192.168.0.0/23'), qr/\/24 bis \/30/, 'rejects ranges larger than /24');
like(FHEMCMS_NetworkScanSubnetError('192.168.1.5/24'), qr/Netzwerkadresse/, 'requires a canonical network address');
like(FHEMCMS_Attr('set', 'CMS', 'networkScanSubnet', '8.8.8.0/24'), qr/Privatnetze/,
    'rejects an unsafe scope in the FHEM attribute callback');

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

my $emptyMap = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($emptyMap->{status}, 'idle', 'an unscanned device reports idle');
ok(!$emptyMap->{scanConfigured}, 'scan remains unavailable without an explicit subnet');
like(FHEMCMS_Set($hash, 'CMS', 'scanNetwork'), qr/networkScanSubnet/, 'refuses a scan without a configured scope');

$attr{CMS}{networkScanSubnet} = '192.168.178.0/24';
is(FHEMCMS_Set($hash, 'CMS', 'scanNetwork'), undef, 'starts a manual background scan');
is(scalar(@blockingCalls), 1, 'starts exactly one worker');
is($blockingCalls[0][0], 'FHEMCMS_NetworkScanWorker', 'uses the dedicated background worker');
is($blockingCalls[0][3], 45, 'bounds the worker lifetime');
my $running = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($running->{status}, 'running', 'exposes the running state to the map');
ok($running->{scanConfigured}, 'exposes the explicit scan scope state');
is(FHEMCMS_Set($hash, 'CMS', 'scanNetwork'), undef, 'repeated start does not create another concurrent worker');
is(scalar(@blockingCalls), 1, 'keeps at most one scan per CMS device');

my $job = $FHEMCMS_NETWORK_SCAN_JOBS{CMS};
my $result = encode_base64(JSON::PP->new->utf8->encode({
    name => 'CMS', token => $job->{token}, subnet => $job->{subnet}, scanDurationSec => 1.25,
    devices => [{mac => 'AA:BB:CC:DD:EE:02',ip => '192.168.178.2'}],
}), '');
FHEMCMS_NetworkScanDone($result);
my $complete = JSON::PP->new->decode(FHEMCMS_Get($hash, 'CMS', 'networkmap'));
is($complete->{status}, 'done', 'publishes a completed scan');
is($complete->{meta}{subnet}, '192.168.178.0/24', 'persists the selected scope');
is($complete->{devices}{'AA:BB:CC:DD:EE:02'}{state}, 'online', 'returns a discovered neighbor to the map');
ok(-f File::Spec->catfile($root, 'fhem-cms-data', 'CMS', 'network.json'), 'atomically persists the network inventory');
is($readings{CMS}{netDevicesOnline}, 1, 'updates the compact online summary reading');

done_testing();