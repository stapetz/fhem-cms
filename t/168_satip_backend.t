use strict;
use warnings;
use Test::More;
use IO::Handle ();
use Socket qw(AF_UNIX SOCK_STREAM PF_UNSPEC);
use JSON::PP ();

require './FHEM/01_FHEMCMS.pm';

sub config_for_sat {
    my ($widget) = @_;
    return {schemaVersion => 5, settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'tv', title => 'TV', widgets => [$widget]}]};
}
my $legacyWidget = {id => 'sat1', type => 'sat-receiver', device => 'Receiver',
    grid => {col => 1, row => 2, w => 8, h => 7}};
is(FHEMCMS_ValidateConfig(config_for_sat($legacyWidget), 5), undef, 'preserves legacy Enigma2 configurations');
is(FHEMCMS_ValidateConfig(config_for_sat({%{$legacyWidget}, sourceType => 'enigma2', mediaMode => 'radio'}), 5),
    undef, 'accepts explicit Enigma2 and radio mode');
my $satWidget = {id => 'sat2', type => 'sat-receiver', sourceType => 'satip',
    satipHost => '192.168.178.23', satipName => 'EyeTV', satipCap => 'DVBS2-4', mediaMode => 'tv',
    grid => {col => 1, row => 2, w => 8, h => 7}};
is(FHEMCMS_ValidateConfig(config_for_sat($satWidget), 5), undef, 'accepts SAT>IP without FHEM device');
is(FHEMCMS_ValidateConfig(config_for_sat({%{$satWidget}, satipScan => 'a' x 64}), 5), undef,
    'accepts immutable SAT>IP scan reference');
is(FHEMCMS_ValidateConfig(config_for_sat({%{$satWidget}, satipAudio => 'ac3'}), 5), undef,
    'accepts AC-3 for SAT>IP');
is(FHEMCMS_ValidateConfig(config_for_sat({%{$satWidget}, satipIncludeData => JSON::PP::true}), 5), undef,
    'data option is a persisted widget boolean');
ok(defined(FHEMCMS_ValidateConfig(config_for_sat({%{$satWidget}, satipIncludeData => 1}), 5)),
    'data option rejects non-boolean input');
for my $invalid (
    {%{$satWidget}, satipHost => '8.8.8.8'},
    {%{$satWidget}, satipHost => '192.168.001.1'},
    {%{$satWidget}, satipName => "bad\nname"},
    {%{$satWidget}, satipCap => 'DVBS2-0'},
    {%{$satWidget}, satipScan => '../channels.json'},
    {%{$satWidget}, mediaMode => 'unknown'},
    {%{$satWidget}, device => 'Receiver'},
    {%{$satWidget}, streamMode => 'original'},
    {%{$satWidget}, satipAudio => 'invalid'},
    {%{$legacyWidget}, satipAudio => 'ac3'},
    {%{$legacyWidget}, sourceType => 'invalid'},
    {%{$legacyWidget}, sourceType => 'enigma2', satipHost => '192.168.178.23'},
) {
    ok(defined(FHEMCMS_ValidateConfig(config_for_sat($invalid), 5)), 'rejects invalid receiver source configuration');
}

my ($tuners, $error) = FHEMCMS_SatCapabilities('DVBS2-4,DVBT-2,DVBC-1');
is($error, undef, 'accepts SAT>IP tuner capabilities');
is_deeply($tuners, [
    {type => 'DVBS2', count => 4},
    {type => 'DVBT', count => 2},
    {type => 'DVBC', count => 1},
], 'preserves reception types and tuner counts');
($tuners, $error) = FHEMCMS_SatCapabilities(' DVBS-1, DVBT2-2 ');
is($error, undef, 'accepts the other supported types and surrounding whitespace');
is_deeply($tuners, [{type => 'DVBS', count => 1}, {type => 'DVBT2', count => 2}],
    'parses DVB-S and DVB-T2');
my $tv = {src => 1, freq => '11494', pol => 'h', msys => 'dvbs2', sr => 22000,
    serviceId => 42, pmt => 100, vpid => 101, apid => 102, kind => 'tv'};
my $httpSource = FHEMCMS_SatIPHttpSource('192.168.178.23', {%{$tv}, mtype => '8psk', fec => '23'});
is($httpSource->{reference},
    '?src=1&freq=11494&pol=h&ro=0.35&msys=dvbs2&mtype=8psk&plts=off&sr=22000&fec=23&specinv=0&pids=0,17,100,18,101,102',
    'constructs validated HTTP TV stream');
ok(!FHEMCMS_SatIPHttpSource('8.8.8.8', {%{$tv}, mtype => '8psk', fec => '23'}),
    'rejects public HTTP stream host');
for my $src (3, 4) {
    like(FHEMCMS_SatIPHttpSource('192.168.178.23', {%{$tv}, src => $src, mtype => '8psk', fec => '23'})->{reference},
        qr/\?src=$src&/, 'plays channels discovered on additional source positions');
}
ok(!FHEMCMS_SatIPHttpSource('192.168.178.23', {%{$tv}, src => 5, mtype => '8psk', fec => '23'}),
    'rejects source positions outside the supported scan range');
ok(!FHEMCMS_SatIPHttpSource('192.168.178.23', {%{$tv}, mtype => '8psk', fec => '23&src=2'}),
    'rejects injected tuning parameters');
my $httpRadio = {%{$tv}, kind => 'radio', mtype => 'qpsk', msys => 'dvbs'};
delete($httpRadio->{vpid});
like(FHEMCMS_SatIPHttpSource('192.168.178.23', $httpRadio)->{reference},
    qr/pids=0,17,100,18,102\z/, 'constructs radio stream with EIT and without a video PID');
my $dataChannel = {%{$httpRadio}, kind => 'data'};
delete($dataChannel->{apid});
like(FHEMCMS_SatIPHttpSource('192.168.178.23', $dataChannel, 0, undef, 1)->{reference},
    qr/pids=0,17,100\z/, 'data export has tuning metadata and PMT without invented audio/video PIDs');
my $payChannel = {%{$tv}, mtype => '8psk', encrypted => JSON::PP::true};
delete($payChannel->{apid});
delete($payChannel->{vpid});
ok(FHEMCMS_SatIPHttpSource('192.168.178.23', $payChannel, 0, undef, 1),
    'encrypted metadata can be exported without unconfirmed elementary PIDs');
ok(!FHEMCMS_SatIPHttpSource('192.168.178.23', {%{$httpRadio}, serviceId => '1&src=2'}),
    'rejects injected service id');
my ($command, $commandError) = FHEMCMS_SatIPStreamCommand('192.168.178.23', $tv);
is($commandError, undef, 'accepts a validated SAT>IP television service');
is_deeply($command, ['ffmpeg', '-rtsp_transport', 'tcp', '-i',
    'rtsp://192.168.178.23:554/?src=1&freq=11494&pol=h&msys=dvbs2&sr=22000&pids=0,100,101,102',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-f', 'mpegts', 'pipe:1'],
    'builds television ffmpeg argument array and RTSP URL');
my $radio = {%{$tv}, kind => 'radio'};
delete($radio->{vpid});
($command, $commandError) = FHEMCMS_SatIPStreamCommand('10.0.0.3', $radio);
is($commandError, undef, 'accepts a radio service without a video PID');
is_deeply($command, ['ffmpeg', '-rtsp_transport', 'tcp', '-i',
    'rtsp://10.0.0.3:554/?src=1&freq=11494&pol=h&msys=dvbs2&sr=22000&pids=0,100,102',
    '-vn', '-c:a', 'aac', '-b:a', '192k', '-f', 'mpegts', 'pipe:1'],
    'builds radio ffmpeg argument array without a video PID');
for my $case (
    ['8.8.8.8', $tv], ['192.168.178.23;id', $tv],
    ['192.168.178.23', {%{$tv}, src => 0}],
    ['192.168.178.23', {%{$tv}, src => 256}],
    ['192.168.178.23', {%{$tv}, freq => '11494&src=2'}],
    ['192.168.178.23', {%{$tv}, freq => '30001'}],
    ['192.168.178.23', {%{$tv}, pol => 'h;id'}],
    ['192.168.178.23', {%{$tv}, msys => 'dvbc'}],
    ['192.168.178.23', {%{$tv}, sr => 100001}],
    ['192.168.178.23', {%{$tv}, pmt => 8191}],
    ['192.168.178.23', {%{$tv}, vpid => 100}],
    ['192.168.178.23', {%{$tv}, apid => '102,103'}],
    ['192.168.178.23', {%{$tv}, kind => 'radio'}],
    ['192.168.178.23', {%{$radio}, vpid => []}],
    ['192.168.178.23', {%{$tv}, kind => 'unknown'}],
) {
    (undef, $commandError) = FHEMCMS_SatIPStreamCommand(@{$case});
    ok(defined($commandError), 'rejects invalid SAT>IP stream input');
}
for my $invalid ('', 'DVBS2-0', 'DVBS2-100', 'DVBS2-4,', 'DVBS2-4,DVBS2-1',
    'DVBS2-4,UNKNOWN-1', 'DVBS2-4' . ("\n" x 257), undef, []) {
    (undef, $error) = FHEMCMS_SatCapabilities($invalid);
    ok(defined($error), 'rejects invalid or unsupported capabilities');
}

my ($location, $locationError) = FHEMCMS_SatDescriptionLocation(
    'http://192.168.178.23:81/description.xml', '192.168.178.23');
is($locationError, undef, 'accepts a description on the private discovery sender');
is_deeply($location, {scheme => 'http', port => 81, path => '/description.xml'},
    'preserves the advertised port and description path');
for my $case (
    ['http://8.8.8.8/description.xml', '8.8.8.8'],
    ['http://127.0.0.1/description.xml', '127.0.0.1'],
    ['http://192.168.178.24/description.xml', '192.168.178.23'],
    ['http://192.168.178.23:99999/description.xml', '192.168.178.23'],
    ['http://192.168.178.23/description.xml?redirect=1', '192.168.178.23'],
    ['http://user@192.168.178.23/description.xml', '192.168.178.23'],
    ['https://192.168.178.23/description.xml', '192.168.178.23'],
    ['http://192.168.178.23', '192.168.178.23'],
) {
    (undef, $locationError) = FHEMCMS_SatDescriptionLocation(@{$case});
    ok(defined($locationError), "rejects unsafe description location $case->[0]");
}

my $ssdp = "HTTP/1.1 200 OK\r\nST: urn:ses-com:device:SatIPServer:1\r\n"
    . "LOCATION: http://192.168.178.23:81/description.xml\r\n\r\n";
my ($candidate, $ssdpError) = FHEMCMS_SatDiscoveryResponse($ssdp, '192.168.178.23');
is($ssdpError, undef, 'accepts a matching SAT>IP SSDP response');
is_deeply($candidate, {host => '192.168.178.23', port => 81,
    location => 'http://192.168.178.23:81/description.xml'}, 'extracts a safe candidate');
my $withRepeatedHeaders = $ssdp;
$withRepeatedHeaders =~ s/\r\n\r\n/\r\nCache-Control: max-age=30\r\nCache-Control: public\r\n\r\n/;
($candidate, $ssdpError) = FHEMCMS_SatDiscoveryResponse($withRepeatedHeaders, '192.168.178.23');
is($ssdpError, undef, 'allows repeated unrelated SSDP headers');
for my $case (
    [$ssdp, '192.168.178.24'],
    [$ssdp, '8.8.8.8'],
    ["HTTP/1.1 200 OK\r\nST: upnp:rootdevice\r\nLOCATION: http://192.168.178.23/a\r\n\r\n", '192.168.178.23'],
    ["HTTP/1.1 301 Moved\r\nST: urn:ses-com:device:SatIPServer:1\r\nLOCATION: http://192.168.178.23/a\r\n\r\n", '192.168.178.23'],
    ["HTTP/1.1 200 OK\r\nST: urn:ses-com:device:SatIPServer:1\r\nLOCATION: http://192.168.178.23/a\r\nLocation: http://192.168.178.23/b\r\n\r\n", '192.168.178.23'],
    [$ssdp . ('x' x 8193), '192.168.178.23'],
) {
    (undef, $ssdpError) = FHEMCMS_SatDiscoveryResponse(@{$case});
    ok(defined($ssdpError), 'rejects unsafe or invalid SSDP response');
}

my $xml = <<'XML';
<?xml version="1.0" encoding="utf-8"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <device>
    <deviceType>urn:ses-com:device:SatIPServer:1</deviceType>
    <friendlyName>EyeTV &amp; SAT</friendlyName>
    <modelName>Netstream</modelName><modelNumber>1</modelNumber><serialNumber>42</serialNumber>
    <satip:X_SATIPCAP xmlns:satip="urn:ses-com:satip">DVBS2-4</satip:X_SATIPCAP>
  </device>
</root>
XML
my ($description, $parseError) = FHEMCMS_SatDescriptionParse($xml, '192.168.178.23', 81);
is($parseError, undef, 'parses SAT>IP UPnP description');
is_deeply($description, {host => '192.168.178.23', port => 81, friendlyName => 'EyeTV & SAT',
    modelName => 'Netstream', modelNumber => '1', serialNumber => '42',
    satipCap => 'DVBS2-4', tuners => [{type => 'DVBS2', count => 4}]}, 'extracts metadata and tuners');
for my $invalid (
    '<!DOCTYPE root [<!ENTITY x SYSTEM "file:///etc/passwd">]>' . $xml,
    $xml =~ s/urn:ses-com:satip/urn:invalid/r,
    $xml =~ s/SatIPServer:1/MediaServer:1/r,
    $xml =~ s{<friendlyName>}{<friendlyName>first</friendlyName><friendlyName>}r,
    $xml =~ s{EyeTV &amp; SAT}{x x}r . (' ' x 65537),
    '<root>',
) {
    (undef, $parseError) = FHEMCMS_SatDescriptionParse($invalid, '192.168.178.23', 81);
    ok(defined($parseError), 'rejects unsafe or invalid description');
}
(undef, $parseError) = FHEMCMS_SatDescriptionParse($xml, '8.8.8.8', 81);
ok(defined($parseError), 'rejects non-private description host');

our (%attr, %defs, %data, %selectlist, %FW_webArgs, %FHEMCMS_SAT_DISCOVERY_JOBS, @FW_httpheader, $FW_chash, $FW_wname);
sub Log3 { return; }
sub InternalTimer { return; }
sub RemoveInternalTimer { return; }
sub HttpUtils_Close { my ($request) = @_; close($request->{conn}) if $request->{conn}; delete($request->{conn}); return; }
my $authorized = 1;
sub Authorized { return $authorized; }
my $blockingArguments;
sub BlockingCall { $blockingArguments = [@_]; return {pid => 123}; }
{
    no warnings qw(redefine once);
    my ($upstream, $response);
    my $published = {%{$satWidget}, satipScan => 'a' x 64};
    my $service = {%{$tv}, mtype => '8psk', fec => '23'};
    local *main::FHEMCMS_CreateDataDir = sub { return (undef, '/test'); };
    local *main::FHEMCMS_ReadVersion5State = sub { return ({live => config_for_sat($published)}, undef); };
    local *main::FHEMCMS_SatLiveChannels = sub { return ($published, [$service], undef); };
    local *main::HttpUtils_Connect = sub { $upstream = $_[0]; return undef; };
    local *main::FW_addToWritebuffer = sub { $response = $_[1]; return 1; };
    local $defs{CMS} = {TYPE => 'FHEMCMS'};
    local $FW_chash = {};
    local @FW_httpheader = ('GET /fhemcms-sat-stream/CMS/sat2?channel=0 HTTP/1.1');
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat2?channel=0');
    like($upstream->{url}, qr{^http://192\.168\.178\.23:80/\?src=1.*pids=0,17,100,18,101,102$},
        'streams only the published channel through the private HTTP source');
    socketpair(my $client, my $server, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
    $upstream->{conn} = $client;
    FHEMCMS_SatConnected($upstream, undef);
    FHEMCMS_SatStreamWrite($upstream);
    sysread($server, my $query, 8192);
    like($query, qr{^GET /\?src=1.* HTTP/1\.0\r\n}, 'sends raw HTTP request');
    my $packet = pack('CCCC', 0x47, 0x40, 0, 0x10) . ("\xff" x 184);
    syswrite($server, "HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\nContent-Length: 0\r\n\r\n" . $packet x 3);
    FHEMCMS_SatStreamRead($upstream);
    like($response, qr{HTTP/1\.1 200 OK.*\r\n\r\n}s, 'forwards stream despite Content-Length zero');
    my ($body) = $response =~ /\r\n\r\n(.*)\z/s;
    is(length($body), 3 * 188, 'retains TS packet length');
    my $section = substr($body, 5, 16);
    my ($pat, $patError) = FHEMCMS::SatPsi::pat($section);
    is($patError, undef, 'replacement PAT has valid CRC');
    is_deeply($pat->{programs}, {42 => 100}, 'PAT selects only the requested service');
    is(ord(substr($body, 3, 1)) & 15, 0, 'replacement PAT starts continuity counter');
    is(ord(substr($body, 191, 1)) & 15, 1, 'replacement PAT advances continuity counter');
    FHEMCMS_SatStreamClose($upstream->{satId});
    ok(!exists($selectlist{$upstream}), 'releases upstream selection entry on close');
    close($server);
}
{
    no warnings qw(redefine once);
    my (@upstreams, @responses);
    my $published = {%{$satWidget}, satipScan => 'a' x 64, satipAudio => 'ac3'};
    my $service = {%{$tv}, mtype => '8psk', fec => '23'};
    local *main::FHEMCMS_CreateDataDir = sub { return (undef, '/test'); };
    local *main::FHEMCMS_ReadVersion5State = sub { return ({live => config_for_sat($published)}, undef); };
    local *main::FHEMCMS_SatLiveChannels = sub { return ($published, [$service], undef); };
    local *main::HttpUtils_Connect = sub { push(@upstreams, $_[0]); return undef; };
    local *main::FW_addToWritebuffer = sub { push(@responses, $_[1]); return 1; };
    local $defs{CMS} = {TYPE => 'FHEMCMS'};
    local $FW_chash = {};
    local @FW_httpheader = ('GET /fhemcms-sat-stream/CMS/sat2?channel=0 HTTP/1.1');
    my $make_pmt = sub {
        my ($ac3, $serviceId) = @_;
        my $body = pack('nn', 0xe065, 0xf000)
            . pack('Cnn', 0x1b, 0xe065, 0xf000)
            . pack('Cnn', 3, 0xe066, 0xf000);
        $body .= pack('CnnCCC', 6, 0xe067, 0xf003, 0x6a, 1, 0) if ($ac3);
        my $length = length($body) + 9;
        my $pmt = pack('CCCnCCC', 2, 0xb0 | ($length >> 8), $length & 255, $serviceId // 42, 0xc1, 0, 0) . $body;
        return $pmt . pack('N', FHEMCMS::SatPsi::crc32($pmt));
    };
    my $packet = sub {
        my ($pid, $payload, $counter) = @_;
        return pack('CCCC', 0x47, 0x40 | ($pid >> 8), $pid & 255, 0x10 | ($counter // 0))
            . "\0" . $payload . ("\xff" x (183 - length($payload)));
    };
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat2?channel=0');
    like($upstreams[0]{url}, qr/pids=0,17,100\z/, 'AC-3 probe requests only PSI before streaming');
    socketpair(my $client, my $server, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
    $upstreams[0]{conn} = $client;
    FHEMCMS_SatConnected($upstreams[0], undef);
    FHEMCMS_SatStreamWrite($upstreams[0]);
    sysread($server, my $request, 8192);
    my $pmtPacket = $packet->(100, $make_pmt->(1));
    my ($parsedDolby, $dolbyError) = FHEMCMS_SatDolbyPmt($make_pmt->(1), $service);
    is($dolbyError, undef, 'identifies DVB AC-3 descriptor in a validated PMT');
    is_deeply([@{$parsedDolby}{qw(pid pcr)}], [103, 101], 'retains audio and PCR PIDs');
    my ($audioInfo, $audioError) = FHEMCMS_SatAudioPmt($make_pmt->(1), $service, 'tracks');
    is($audioError, undef, 'lists PMT audio without selecting or transcoding');
    is_deeply($audioInfo->{tracks}, [
        {pid => 102, codec => 'mpeg', language => ''},
        {pid => 103, codec => 'ac3', language => ''},
    ], 'lists all supported MPEG and DVB Dolby PIDs');
    my ($mpegAudio, $mpegError) = FHEMCMS_SatAudioPmt($make_pmt->(1), $service, 102);
    is($mpegError, undef, 'selects the requested MPEG audio PID');
    my ($mpegPmt, $mpegPmtError) = FHEMCMS::SatPsi::pmt($mpegAudio->{section});
    is($mpegPmtError, undef, 'selected MPEG PMT retains a valid CRC');
    is_deeply($mpegPmt->{audio}, [102], 'selected PMT contains only the chosen MPEG track');
    (undef, $audioError) = FHEMCMS_SatAudioPmt($make_pmt->(1), $service, 999);
    is($audioError, 'SATIP_AUDIO_UNAVAILABLE', 'missing selected PID never falls back');
    my $languages = pack('CCa3C', 0x0a, 4, 'deu', 0);
    my $languageBody = pack('nn', 0xe065, 0xf000) . pack('Cnn', 0x1b, 0xe065, 0xf000)
        . pack('Cnn', 0x0f, 0xe066, 0xf000 | length($languages)) . $languages
        . pack('CnnCC', 6, 0xe067, 0xf002, 0x7a, 0);
    my $languageLength = length($languageBody) + 9;
    my $languagePmt = pack('CCCnCCC', 2, 0xb0 | ($languageLength >> 8), $languageLength & 255,
        42, 0xc1, 0, 0) . $languageBody;
    $languagePmt .= pack('N', FHEMCMS::SatPsi::crc32($languagePmt));
    ($audioInfo, $audioError) = FHEMCMS_SatAudioPmt($languagePmt, $service, 'tracks');
    is($audioError, undef, 'parses AAC and E-AC-3 audio descriptors');
    is_deeply($audioInfo->{tracks}, [
        {pid => 102, codec => 'aac', language => 'deu'},
        {pid => 103, codec => 'eac3', language => ''},
    ], 'preserves confirmed ISO-639 language and codec');
    my ($eac3, $eac3Error) = FHEMCMS_SatAudioPmt($languagePmt, $service, 103);
    is($eac3Error, undef, 'selects DVB E-AC-3');
    is(ord(substr($eac3->{section}, 17, 1)), 0x87, 'signals the selected E-AC-3 track to mpegts.js');
    my $badCrc = $make_pmt->(1);
    substr($badCrc, -1, 1) = chr(ord(substr($badCrc, -1, 1)) ^ 1);
    (undef, $dolbyError) = FHEMCMS_SatDolbyPmt($badCrc, $service);
    like($dolbyError, qr/Pruefsumme/, 'rejects corrupted PMT');
    (undef, $dolbyError) = FHEMCMS_SatDolbyPmt($make_pmt->(1), {%{$service}, serviceId => 43});
    like($dolbyError, qr/PMT/, 'rejects PMT for another service');
    my $largeDescriptors = pack('CC', 0x40, 200) . ('x' x 200);
    my $largeBody = pack('nn', 0xe070, 0xf000 | length($largeDescriptors)) . $largeDescriptors
        . pack('Cnn', 0x1b, 0xe065, 0xf000)
        . pack('CnnCCC', 6, 0xe067, 0xf003, 0x6a, 1, 0);
    my $largeLength = length($largeBody) + 9;
    my $largePmt = pack('CCCnCCC', 2, 0xb0 | ($largeLength >> 8), $largeLength & 255, 42, 0xc1, 0, 0)
        . $largeBody;
    $largePmt .= pack('N', FHEMCMS::SatPsi::crc32($largePmt));
    my ($largeDolby, $largeError) = FHEMCMS_SatDolbyPmt($largePmt, $service);
    is($largeError, undef, 'accepts a multi-packet replacement PMT');
    is($largeDolby->{pcr}, 112, 'preserves a separate PCR PID');
    like(FHEMCMS_SatIPHttpSource('192.168.178.23', {%{$service}, apid => 103}, 0, 112)->{reference},
        qr/pids=0,17,100,18,101,103,112\z/, 'requests the separate PCR PID');
    my $packetState = {tsBuffer => '', source => $httpSource, pmtPid => 100, dolbyPmt => $largeDolby->{section}};
    my ($rewritten, $rewriteError) = FHEMCMS_SatStreamPackets($packetState, $pmtPacket x 3);
    is($rewriteError, undef, 'rewrites multi-packet PMTs');
    my %sectionState;
    my @assembled;
    for (my $offset = 0; $offset < length($rewritten); $offset += 188) {
        my ($sections, $error) = FHEMCMS::SatPsi::packets(\%sectionState, substr($rewritten, $offset, 188));
        is($error, undef, 'replacement PMT continuity is valid');
        push(@assembled, @{$sections});
    }
    is_deeply(\@assembled, [($largeDolby->{section}) x 3], 'fragmented PMTs reconstruct and repeat correctly');
    my $otherServicePmt = $make_pmt->(1, 43);
    syswrite($server, "HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\n\r\n"
        . join('', map { $packet->(100, $otherServicePmt, $_) } 0 .. 2));
    FHEMCMS_SatStreamRead($upstreams[0]);
    is(scalar(@responses), 0, 'unrelated service PMTs on a shared PID do not fail the audio probe');
    is(scalar(@upstreams), 1, 'audio probe waits for the selected service PMT');
    syswrite($server, $packet->(100, $make_pmt->(1), 3));
    FHEMCMS_SatStreamRead($upstreams[0]);
    is(scalar(@responses), 0, 'does not send a success response before selecting a track');
    is(scalar(@upstreams), 2, 'reconnects after finding AC-3');
    like($upstreams[1]{url}, qr/pids=0,17,100,18,101,103\z/, 'requests the AC-3 PID instead of MPEG audio');
    socketpair(my $client2, my $server2, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
    $upstreams[1]{conn} = $client2;
    FHEMCMS_SatConnected($upstreams[1], undef);
    FHEMCMS_SatStreamWrite($upstreams[1]);
    sysread($server2, $request, 8192);
    syswrite($server2, "HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\n\r\n" . $pmtPacket x 3);
    FHEMCMS_SatStreamRead($upstreams[1]);
    like($responses[0], qr{HTTP/1\.1 200 OK}, 'starts the selected stream');
    my ($body) = $responses[0] =~ /\r\n\r\n(.*)\z/s;
    my $selectedPmt = substr($body, 5, length($make_pmt->(1)) - 5);
    my ($pmt, $pmtError) = FHEMCMS::SatPsi::pmt($selectedPmt);
    is($pmtError, undef, 'replacement PMT has valid checksum');
    is(ord(substr($selectedPmt, 17, 1)), 0x81, 'PMT identifies DVB AC-3 in the format understood by mpegts.js');
    is(unpack('n', substr($selectedPmt, 18, 2)) & 0x1fff, 103, 'PMT advertises the AC-3 audio PID');
    is_deeply($pmt->{audio}, [], 'PMT does not advertise an MPEG audio track');
    is_deeply($pmt->{video}, [101], 'replacement PMT preserves the selected video');
    FHEMCMS_SatStreamClose($upstreams[1]{satId});
    close($server);
    close($server2);
    @upstreams = ();
    @responses = ();
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat2?channel=0');
    socketpair(my $client3, my $server3, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
    $upstreams[0]{conn} = $client3;
    FHEMCMS_SatConnected($upstreams[0], undef);
    FHEMCMS_SatStreamWrite($upstreams[0]);
    sysread($server3, $request, 8192);
    my $noAc3 = $packet->(100, $make_pmt->(0));
    syswrite($server3, "HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\n\r\n" . $noAc3 x 3);
    FHEMCMS_SatStreamRead($upstreams[0]);
    like($responses[0], qr/422 Unprocessable Entity.*SATIP_AC3_UNAVAILABLE/s, 'missing AC-3 is explicitly reported');
    is(scalar(@upstreams), 1, 'does not fall back to the standard audio track');
    close($server3);
    for my $selection ('tracks', '102', '999') {
        @upstreams = ();
        @responses = ();
        FHEMCMS_SatStreamEndpoint("/fhemcms-sat-stream/CMS/sat2?channel=0&audio=$selection");
        socketpair(my $probeClient, my $probeServer, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
        $upstreams[0]{conn} = $probeClient;
        FHEMCMS_SatConnected($upstreams[0], undef);
        FHEMCMS_SatStreamWrite($upstreams[0]);
        sysread($probeServer, $request, 8192);
        syswrite($probeServer, "HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\n\r\n" . $pmtPacket x 3);
        my $id = $upstreams[0]{satId};
        FHEMCMS_SatStreamRead($upstreams[0]);
        if ($selection eq 'tracks') {
            like($responses[0], qr{200 OK.*Content-Type: application/json}s, 'metadata returns JSON instead of video');
            my ($json) = $responses[0] =~ /\r\n\r\n(.*)\z/s;
            is_deeply(JSON::PP->new->decode($json)->{tracks},
                [{pid => 102, codec => 'mpeg', language => ''}, {pid => 103, codec => 'ac3', language => ''}],
                'metadata endpoint returns exact track shape');
            ok(!exists($main::FHEMCMS_SAT_STREAMS{$id}), 'metadata releases its stream slot');
            is(scalar(@upstreams), 1, 'metadata does not open a playback connection');
        } elsif ($selection eq '102') {
            is(scalar(@upstreams), 2, 'explicit audio PID reconnects for playback');
            like($upstreams[1]{url}, qr/pids=0,17,100,18,101,102\z/, 'player selection overrides legacy AC-3 preference');
            FHEMCMS_SatStreamClose($id);
        } else {
            like($responses[0], qr/422 Unprocessable Entity.*SATIP_AUDIO_UNAVAILABLE/s,
                'unknown PID is rejected after PMT validation');
            is(scalar(@upstreams), 1, 'unknown PID never falls back');
        }
        close($probeServer);
    }
    for my $invalid ('audio=8191', 'audio=0', 'audio=102&audio=103', 'audio=abc', 'audio=102%26src=2') {
        @responses = ();
        @upstreams = ();
        FHEMCMS_SatStreamEndpoint("/fhemcms-sat-stream/CMS/sat2?channel=0&$invalid");
        like($responses[0], qr/404 Not Found/, 'rejects malformed audio query');
        is(scalar(@upstreams), 0, 'invalid audio query opens no receiver connection');
    }
}
{
    no warnings qw(redefine once);
    my @authSubjects;
    my ($response, @log);
    local *main::Authorized = sub { push(@authSubjects, $_[2]); return 1; };
    local *main::Log3 = sub { push(@log, $_[2]); return; };
    local *main::FHEMCMS_CreateDataDir = sub { return (undef, '/test'); };
    local *main::FHEMCMS_ReadVersion5State = sub {
        return ({live => config_for_sat($satWidget)}, undef);
    };
    local *main::FW_addToWritebuffer = sub { $response = $_[1]; return 1; };
    local $defs{CMS} = {TYPE => 'FHEMCMS'};
    local $FW_chash = {};
    local @FW_httpheader = ('GET /fhemcms-sat-stream/CMS/sat2 HTTP/1.1');
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat2');
    like($response, qr/404 Not Found/, 'rejects SAT>IP stream without a published channel list');
    like(join(' ', @log), qr/SAT>IP-Sender nicht verfuegbar/, 'logs unavailable SAT>IP channel list');
    ok(!grep(!defined($_), @authSubjects), 'does not check authorization for a missing FHEM device');
}
my ($httpRequest, $httpResult, $httpError);
{
    no warnings 'redefine';
    local *main::HttpUtils_Connect = sub { $httpRequest = shift; return undef; };
    my $callback = sub { ($httpResult, $httpError) = @_; };
    is(FHEMCMS_SatDescriptionFetch('http://192.168.178.23:81/description.xml',
        '192.168.178.23', $callback), undef, 'starts nonblocking description fetch');
    like($httpRequest->{satRequest}, qr/Accept-Encoding: identity/, 'requests uncompressed data');
    FHEMCMS_SatDescriptionFinish($httpRequest, undef, $xml);
    is($httpResult->{friendlyName}, 'EyeTV & SAT', 'returns parsed metadata to callback');
    is($httpError, undef, 'reports no fetch error on success');
    $attr{global}{proxy} = 'http://proxy';
    like(FHEMCMS_SatDescriptionFetch('http://192.168.178.23:81/description.xml',
        '192.168.178.23', $callback), qr/Proxy/, 'rejects global proxy');
    delete($attr{global}{proxy});
}

my $module = {};
FHEMCMS_Initialize($module);
is($data{FWEXT}{'/fhemcms-sat-discover'}{FUNC}, 'FHEMCMS_SatDiscoveryEndpoint',
    'registers the discovery endpoint');
$defs{CMS} = {TYPE => 'FHEMCMS'};
$defs{WEB} = {CSRFTOKEN => 'test-token'};
$FW_wname = 'WEB';
$FW_chash = {};
@FW_httpheader = ('POST /fhemcms-sat-discover HTTP/1.1');
%FW_webArgs = (cms => 'CMS', op => 'start');
my (undef, $response) = FHEMCMS_SatDiscoveryEndpoint('/fhemcms-sat-discover');
like(JSON::PP->new->decode($response)->{error}, qr/CSRF/, 'requires CSRF token');
$FW_webArgs{fwcsrf} = 'test-token';
{
    no warnings qw(redefine once);
    my @requests;
    local *main::HttpUtils_Connect = sub { push(@requests, shift); return undef; };
    (undef, $response) = FHEMCMS_SatDiscoveryEndpoint('/fhemcms-sat-discover?op=start');
    is(JSON::PP->new->decode($response)->{status}, 'running', 'starts SSDP job without blocking');
    is($blockingArguments->[0], 'FHEMCMS_SatDiscoveryWorker', 'uses FHEM worker for SSDP');
    my $job = $FHEMCMS_SAT_DISCOVERY_JOBS{CMS};
    my $encoded = MIME::Base64::encode_base64(JSON::PP->new->utf8->encode({
        cms => 'CMS', token => $job->{token},
        candidates => [{host => '192.168.178.23', location => 'http://192.168.178.23:81/description.xml'}],
    }), '');
    FHEMCMS_SatDiscoveryDone($encoded);
    is(scalar @requests, 1, 'fetches discovered description asynchronously');
    FHEMCMS_SatDescriptionFinish($requests[0], undef, $xml);
    @FW_httpheader = ('GET /fhemcms-sat-discover HTTP/1.1');
    %FW_webArgs = (cms => 'CMS', op => 'status');
    (undef, $response) = FHEMCMS_SatDiscoveryEndpoint('/fhemcms-sat-discover?op=status');
    my $status = JSON::PP->new->decode($response);
    is($status->{status}, 'done', 'completes discovery after metadata callback');
    is($status->{devices}[0]{satipCap}, 'DVBS2-4', 'returns tuner data in JSON');
    $authorized = 0;
    (undef, $response) = FHEMCMS_SatDiscoveryEndpoint('/fhemcms-sat-discover');
    like(JSON::PP->new->decode($response)->{error}, qr/Zugriff/, 'rejects unauthorized status requests');
    $authorized = 1;
    @FW_httpheader = ('POST /fhemcms-sat-discover HTTP/1.1');
    %FW_webArgs = (cms => 'CMS', op => 'start', host => '192.168.178.23', fwcsrf => 'test-token');
    @requests = ();
    (undef, $response) = FHEMCMS_SatDiscoveryEndpoint('/fhemcms-sat-discover');
    is(JSON::PP->new->decode($response)->{status}, 'running', 'starts manual IPv4 discovery');
    like($requests[0]{url}, qr/:80\/description\.xml\z/, 'tries manual description at port 80');
    FHEMCMS_SatDescriptionFinish($requests[0], 'HTTP 404');
    like($requests[1]{url}, qr/:81\/description\.xml\z/, 'tries EyeTV description at port 81');
    FHEMCMS_SatDescriptionFinish($requests[1], undef, $xml);
    is($FHEMCMS_SAT_DISCOVERY_JOBS{CMS}{status}, 'done', 'completes manual discovery');
    is(scalar @{$FHEMCMS_SAT_DISCOVERY_JOBS{CMS}{devices}}, 1, 'keeps the successful manual candidate');
    $FW_webArgs{host} = '8.8.8.8';
    (undef, $response) = FHEMCMS_SatDiscoveryEndpoint('/fhemcms-sat-discover');
    like(JSON::PP->new->decode($response)->{error}, qr/IPv4/, 'rejects public manual hosts');
}

my $chunked = sprintf("%x\r\n%s\r\n0\r\n\r\n", length($xml), $xml);
for my $case (
    ["HTTP/1.1 200 OK\r\nContent-Length: " . length($xml) . "\r\n\r\n$xml", 0, 'done', $xml],
    ["HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n$chunked", 0, 'done', $xml],
    ["HTTP/1.0 200 OK\r\nContent-Type: text/xml\r\n\r\n$xml", 1, 'done', $xml],
    ["HTTP/1.1 200 OK\r\nContent-Length: 65537\r\n\r\n", 0, 'error'],
    ["HTTP/1.1 200 OK\r\nContent-Length: invalid\r\n\r\n", 0, 'error'],
    ["HTTP/1.1 302 Found\r\nLocation: http://8.8.8.8/\r\n\r\n", 0, 'error'],
    ["HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Length: 1\r\n\r\n", 0, 'error'],
    ["HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n10001\r\n", 0, 'error'],
    ["HTTP/1.0 200 OK\r\nContent-Type: text/xml\r\n\r\n" . ('x' x 65537), 0, 'error'],
    ["HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nshort", 1, 'error'],
    ["HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nshort", 0, 'pending'],
) {
    my ($state, $body) = FHEMCMS_SatDescriptionHttpBody($case->[0], $case->[1]);
    is($state, $case->[2], 'classifies bounded HTTP response correctly');
    is($body, $case->[3], 'extracts HTTP response body') if defined($case->[3]);
}
{
    no warnings qw(redefine once);
    my $request;
    local *main::HttpUtils_Connect = sub { $request = shift; return undef; };
    my ($result, $err);
    is(FHEMCMS_SatDescriptionFetch('http://192.168.178.23:81/description.xml',
        '192.168.178.23', sub { ($result, $err) = @_; }), undef, 'starts bounded socket fetch');
    socketpair(my $client, my $server, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die "socketpair: $!";
    $request->{conn} = $client;
    FHEMCMS_SatDescriptionConnected($request, '');
    FHEMCMS_SatDescriptionWrite($request);
    sysread($server, my $outgoing, 4096);
    like($outgoing, qr{\AGET /description\.xml HTTP/1\.0\r\n}, 'writes the expected HTTP request');
    my $answer = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n$chunked";
    syswrite($server, $answer) == length($answer) or die "socket write: $!";
    FHEMCMS_SatDescriptionRead($request);
    is($err, undef, 'bounded socket fetch succeeds');
    is($result->{satipCap}, 'DVBS2-4', 'bounded socket fetch returns parsed device');
    close($server);
}

done_testing();
