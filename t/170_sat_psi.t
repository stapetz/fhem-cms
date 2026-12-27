use strict;
use warnings;
use Test::More;
use lib './FHEM/lib';
use FHEMCMS::SatPsi;

sub section {
    my ($table, $extension, $body) = @_;
    my $length = length($body) + 9;
    my $data = pack('CCCnCCC', $table, 0xb0 | ($length >> 8), $length & 255, $extension, 0xc1, 0, 0) . $body;
    return $data . pack('N', FHEMCMS::SatPsi::crc32($data));
}

my $pat = section(0, 123, pack('nnnn', 0, 0xe010, 42, 0xe064));
sub packet {
    my ($pid, $counter, $start, $payload) = @_;
    my $padding = 183 - length($payload);
    die 'payload too long' if $padding < 0;
    return pack('CCCC', 0x47, ($start ? 0x40 : 0) | ($pid >> 8), $pid & 255, 0x30 | $counter)
        . chr($padding) . ("\0" x $padding) . $payload;
}
my %packetState;
my $first = packet(0, 0, 1, "\0" . substr($pat, 0, 7));
my $second = packet(0, 1, 0, substr($pat, 7));
my ($sections, $packetError) = FHEMCMS::SatPsi::packets(\%packetState, $first);
is_deeply($sections, [], 'buffers a partial section');
($sections, $packetError) = FHEMCMS::SatPsi::packets(\%packetState, $first);
is_deeply($sections, [], 'ignores duplicate packet without corrupting the section');
($sections, $packetError) = FHEMCMS::SatPsi::packets(\%packetState, $second);
is_deeply($sections, [$pat], 'reassembles a section across TS packets');
my %lost;
FHEMCMS::SatPsi::packets(\%lost, $first);
(undef, $packetError) = FHEMCMS::SatPsi::packets(\%lost, packet(0, 2, 0, substr($pat, 7)));
like($packetError, qr/Paketverlust/, 'rejects discontinuous packet sequence');
is_deeply(\%lost, {}, 'drops incomplete state after packet loss');
my %invalid;
(undef, $packetError) = FHEMCMS::SatPsi::packets(\%invalid, packet(0, 0, 1, "\xff"));
like($packetError, qr/Pointer/, 'rejects invalid pointer');
my ($result, $error) = FHEMCMS::SatPsi::pat($pat);
is($error, undef, 'accepts a CRC-checked PAT');
is_deeply($result->{programs}, {42 => 100}, 'extracts program and PMT PID');
is($result->{transportId}, 123, 'preserves transport identity');
my $broken = $pat;
substr($broken, -1, 1) = chr(ord(substr($broken, -1, 1)) ^ 1);
(undef, $error) = FHEMCMS::SatPsi::pat($broken);
like($error, qr/Pruefsumme/, 'rejects corrupted PAT');

my $pmt = section(2, 42, pack('nn', 0xe065, 0xf000)
    . pack('Cnn', 0x1b, 0xe065, 0xf000)
    . pack('Cnn', 0x0f, 0xe066, 0xf000));
($result, $error) = FHEMCMS::SatPsi::pmt($pmt);
is($error, undef, 'accepts PMT');
is_deeply($result, {serviceId => 42, video => [101], audio => [102], scrambled => 0},
    'extracts video and audio PIDs');
my $ca = pack('CCnn', 9, 4, 1, 0xe100);
my $encrypted = section(2, 42, pack('nn', 0xe065, 0xf006) . $ca);
($result, $error) = FHEMCMS::SatPsi::pmt($encrypted);
is($result->{scrambled}, 1, 'detects conditional access in PMT');

my $service = pack('CCC', 1, 0, 4) . 'Test';
my $descriptor = pack('CC', 0x48, length($service)) . $service;
my $sdt = section(0x42, 123, pack('nC', 1, 0xff)
    . pack('nCn', 42, 0xfc, 0x8000 | length($descriptor)) . $descriptor);
($result, $error) = FHEMCMS::SatPsi::sdt($sdt);
is($error, undef, 'accepts SDT');
is_deeply($result->{services}{42}, {type => 1, kind => 'tv', quality => 'sd',
    name => 'Test', scrambled => 0, encrypted => JSON::PP::false},
    'extracts service type, name and free-to-air flag');
my $scrambledSdt = section(0x42, 123, pack('nC', 1, 0xff)
    . pack('nCn', 42, 0xfc, 0x9000 | length($descriptor)) . $descriptor);
($result, $error) = FHEMCMS::SatPsi::sdt($scrambledSdt);
is($result->{services}{42}{scrambled}, 1, 'detects scrambled service in SDT');
my $bad = section(0x42, 123, pack('nC', 1, 0xff) . pack('nCn', 42, 0xfc, 0x8009) . "\x48");
(undef, $error) = FHEMCMS::SatPsi::sdt($bad);
like($error, qr/Deskriptorlaenge/, 'rejects truncated descriptor loop');
ok(!defined(FHEMCMS::SatPsi::name("\xff")), 'does not guess unsupported DVB name encoding');
is(FHEMCMS::SatPsi::name("\x15M\xc3\xbcnchen"), "M\x{fc}nchen", 'decodes explicitly marked UTF-8');

my ($tuning, $tuningError) = FHEMCMS::SatPsi::satellite_tuning(pack('H*', '0114940001928602200003'));
is($tuningError, undef, 'parses satellite delivery tuning data');
is_deeply($tuning, {freq => 11494, sr => 22000, pol => 'h', msys => 'dvbs2', mtype => '8psk',
    position => 192, east => 1, fec => '34'}, 'converts DVB BCD frequencies and symbol rates to SAT>IP units');
(undef, $tuningError) = FHEMCMS::SatPsi::satellite_tuning(pack('H*', '011f940001928602200003'));
like($tuningError, qr/BCD/, 'rejects malformed tuning BCD');

my $satelliteDescriptor = pack('CC', 0x43, 11) . pack('H*', '0114940001928602200003');
my $transport = pack('nnn', 123, 1, 0xf000 | length($satelliteDescriptor)) . $satelliteDescriptor;
my $nit = section(0x40, 1, pack('nn', 0xf000, 0xf000 | length($transport)) . $transport);
($result, $error) = FHEMCMS::SatPsi::nit($nit);
is($error, undef, 'accepts NIT with satellite delivery descriptor');
is_deeply($result->{transports}, [{transportId => 123, networkId => 1, orbitalTenths => 192, east => 1}],
    'extracts confirmed east orbital position and transport identity');
is_deeply($result->{transponders}, [{freq => 11494, sr => 22000, pol => 'h', msys => 'dvbs2', mtype => '8psk',
    position => 192, east => 1, fec => '34', transportId => 123, networkId => 1}],
    'retains validated tuning data for subsequent transponder scans');
my $outOfRange = pack('CC', 0x43, 11) . pack('H*', '0038000001928602200003');
my $otherTransport = pack('nnn', 124, 1, 0xf000 | length($outOfRange)) . $outOfRange;
($result, $error) = FHEMCMS::SatPsi::nit(section(0x40, 1,
    pack('nn', 0xf000, 0xf000 | (length($transport) + length($otherTransport))) . $transport . $otherTransport));
is($error, undef, 'ignores unsupported tuning ranges without discarding valid NIT');
is(scalar(@{$result->{transponders}}), 1, 'queues only tunable transponders');
my $astra28Descriptor = pack('CC', 0x43, 11) . pack('H*', '0107730002828102200004');
my $astra28Transport = pack('nnn', 999, 2, 0xf000 | length($astra28Descriptor)) . $astra28Descriptor;
($result, $error) = FHEMCMS::SatPsi::nit(section(0x41, 2,
    pack('nn', 0xf000, 0xf000 | length($astra28Transport)) . $astra28Transport));
is_deeply($result->{transponders}[0], {freq => 10773, sr => 22000, pol => 'h',
    msys => 'dvbs', mtype => 'qpsk', position => 282, east => 1, fec => '56',
    transportId => 999, networkId => 2}, 'NIT-other decodes BCD 28.2E, QPSK and FEC without guessing src');
my $badPosition = $satelliteDescriptor;
substr($badPosition, 6, 2) = pack('H*', '1f92');
$transport = pack('nnn', 123, 1, 0xf000 | length($badPosition)) . $badPosition;
(undef, $error) = FHEMCMS::SatPsi::nit(section(0x40, 1,
    pack('nn', 0xf000, 0xf000 | length($transport)) . $transport));
like($error, qr/Satellitenposition/, 'rejects malformed BCD orbital positions');

my %scan;
is(FHEMCMS::SatPsi::collect(\%scan, 0, $pat), undef, 'collects PAT');
is(FHEMCMS::SatPsi::collect(\%scan, 17, $sdt), undef, 'collects SDT');
is(FHEMCMS::SatPsi::collect(\%scan, 16, $nit), undef, 'collects NIT');
my $nitOther = section(0x41, 2, pack('nn', 0xf000,
    0xf000 | length(pack('nnn', 999, 2, 0xf000 | length($satelliteDescriptor)) . $satelliteDescriptor))
    . pack('nnn', 999, 2, 0xf000 | length($satelliteDescriptor)) . $satelliteDescriptor);
is(FHEMCMS::SatPsi::collect(\%scan, 16, $nitOther), undef, 'collects other-network NIT separately');
is($scan{nit}{extension}, 1, 'other NIT never replaces actual NIT');
is(scalar(@{FHEMCMS::SatPsi::transponders(\%scan)}), 2, 'complete actual and other NIT contribute tuning candidates');
my %onlyOther;
FHEMCMS::SatPsi::collect(\%onlyOther, 0, $pat);
FHEMCMS::SatPsi::collect(\%onlyOther, 17, $sdt);
FHEMCMS::SatPsi::collect(\%onlyOther, 16, $nitOther);
(undef, $error) = FHEMCMS::SatPsi::channels(\%onlyOther, 192);
like($error, qr/Unvollstaendige nit/, 'other NIT alone never proves current source position');
(undef, $error) = FHEMCMS::SatPsi::channels(\%scan, 192);
like($error, qr/PMT.*fehlt/, 'does not report incomplete channels');
is(FHEMCMS::SatPsi::collect(\%scan, 100, $pmt), undef, 'collects matching PMT');
my ($channels, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 192);
is($channelError, undef, 'produces channels only for SI-confirmed satellite');
is_deeply($channels, [{name => 'Test', serviceId => 42, kind => 'tv', type => 'tv',
    quality => 'sd', encrypted => JSON::PP::false,
    pmt => 100, apid => 102, vpid => 101}], 'joins PAT, SDT and PMT data');
my %noNit = %scan;
delete $noNit{nit};
my $provenance = {expectedTransportId => 123, expectedNetworkId => 1};
my $inherited;
($channels, $channelError, $inherited) = FHEMCMS::SatPsi::channels(\%noNit, 192, 0, $provenance, 1);
is($channelError, undef, 'confirmed NIT provenance permits a matching transponder without its own NIT');
ok($inherited, 'reports inherited satellite confirmation');
is($channels->[0]{serviceId}, 42, 'returns the observed service');
(undef, $channelError) = FHEMCMS::SatPsi::channels(\%noNit, 192, 0, $provenance);
like($channelError, qr/Unvollstaendige nit/, 'waits for the local NIT before using fallback');
for my $wrong ({expectedTransportId => 124, expectedNetworkId => 1},
    {expectedTransportId => 123, expectedNetworkId => 2}) {
    (undef, $channelError) = FHEMCMS::SatPsi::channels(\%noNit, 192, 0, $wrong, 1);
    like($channelError, qr/widersprechen/, 'rejects inconsistent transport or network identity');
}
(undef, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 192, 0,
    {expectedTransportId => 124, expectedNetworkId => 1}, 1);
like($channelError, qr/widersprechen/, 'also rejects mismatched provenance when local NIT is complete');
my %noPmt = (%noNit, pmts => {});
(undef, $channelError) = FHEMCMS::SatPsi::channels(\%noPmt, 192, 0, $provenance, 1);
like($channelError, qr/PMT.*fehlt/, 'provenance never replaces an actual PMT');
my %partial = (%noNit, nit => {%{$scan{nit}}, last => 1});
($channels, $channelError, $inherited) = FHEMCMS::SatPsi::channels(\%partial, 192, 0, $provenance, 1);
is($channelError, undef, 'incomplete NIT permits fallback when its observed position agrees');
ok($inherited, 'partial NIT fallback is reported');
my $wrongNit = {%{$scan{nit}{sections}{0}}, transports => [
    {transportId => 123, networkId => 1, east => 1, orbitalTenths => 130}]};
$partial{nit} = {%{$partial{nit}}, sections => {0 => $wrongNit}};
(undef, $channelError) = FHEMCMS::SatPsi::channels(\%partial, 192, 0, $provenance, 1);
like($channelError, qr/nicht durch NIT/, 'rejects contradictory partial NIT evidence');
my $sharedPat = section(0, 123, pack('nnnn', 42, 0xe064, 43, 0xe064));
my $sharedSdt = section(0x42, 123, pack('nC', 1, 0xff)
    . pack('nCn', 42, 0xfc, 0x8000 | length($descriptor)) . $descriptor
    . pack('nCn', 43, 0xfc, 0x8000 | length($descriptor)) . $descriptor);
my $otherPmt = section(2, 43, pack('nn', 0xe067, 0xf000)
    . pack('Cnn', 0x1b, 0xe067, 0xf000) . pack('Cnn', 0x0f, 0xe068, 0xf000));
my %shared;
is(FHEMCMS::SatPsi::collect(\%shared, 0, $sharedPat), undef, 'accepts a PMT PID shared by services');
is_deeply([sort keys %{$shared{pids}}], [100], 'requests the shared PMT PID only once');
is(FHEMCMS::SatPsi::collect(\%shared, 17, $sharedSdt), undef, 'collects both service descriptions');
is(FHEMCMS::SatPsi::collect(\%shared, 16, $nit), undef, 'collects the actual NIT');
is(FHEMCMS::SatPsi::collect(\%shared, 100, $pmt), undef, 'collects the first service PMT');
(undef, $error) = FHEMCMS::SatPsi::channels(\%shared, 192);
like($error, qr/PMT fuer Service 43 fehlt/, 'does not invent a PMT for the other service');
is(FHEMCMS::SatPsi::collect(\%shared, 100, $otherPmt), undef, 'collects the second service PMT on the same PID');
($channels, $channelError) = FHEMCMS::SatPsi::channels(\%shared, 192);
is($channelError, undef, 'shared PID services are complete after both PMTs');
is_deeply([map { [$_->{serviceId}, $_->{pmt}, $_->{vpid}, $_->{apid}] } @{$channels}],
    [[42, 100, 101, 102], [43, 100, 103, 104]], 'retains each service and its own streams');
my $unexpectedPmt = section(2, 44, pack('nn', 0xe067, 0xf000));
like(FHEMCMS::SatPsi::collect(\%shared, 100, $unexpectedPmt), qr/PMT gehoert nicht zur PAT/,
    'rejects a service not associated with the shared PID');
is(FHEMCMS::SatPsi::collect(\%shared, 0, $pat), undef, 'replaces a PAT section');
ok(!exists($shared{pmts}{43}), 'forgets PMT data for removed services');
(undef, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 130);
like($channelError, qr/nicht durch NIT bestaetigt/, 'rejects unconfirmed satellite assignment');
FHEMCMS::SatPsi::collect(\%scan, 17, $scrambledSdt);
($channels, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 192);
ok($channels->[0]{encrypted}, 'retains services marked encrypted in SDT for Pay-TV display');
FHEMCMS::SatPsi::collect(\%scan, 17, $sdt);
FHEMCMS::SatPsi::collect(\%scan, 100, $encrypted);
($channels, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 192);
ok($channels->[0]{encrypted}, 'PMT conditional access also prevents false FTA classification');

FHEMCMS::SatPsi::collect(\%scan, 100, $pmt);
for my $case ([1, 'tv', 'sd'], [0x16, 'tv', 'sd'], [0x19, 'tv', 'hd'], [0x1f, 'tv', 'uhd'],
    [2, 'radio', 'audio'], [0x0a, 'radio', 'audio'], [0x0c, 'data', undef], [0x11, undef, undef],
    [0xff, undef, undef]) {
    my ($type, $kind, $quality) = @{$case};
    my $body = pack('CCC', $type, 0, 8) . '  Test  ';
    my $desc = pack('CC', 0x48, length($body)) . $body;
    my $table = section(0x42, 123, pack('nC', 1, 0xff)
        . pack('nCn', 42, 0xfc, 0x8000 | length($desc)) . $desc);
    is(FHEMCMS::SatPsi::collect(\%scan, 17, $table), undef, "collects service type $type");
    ($channels, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 192, 1);
    is($channelError, undef, "classifies service type $type without guessing");
    if (defined($kind)) {
        is($channels->[0]{type}, $kind, "type $type has requested category");
        is($channels->[0]{quality}, $quality, "type $type has requested quality");
        is($channels->[0]{name}, 'Test', 'trims valid DVB sender name');
        ok(JSON::PP::is_bool($channels->[0]{encrypted}) && !$channels->[0]{encrypted}, 'FTA is a JSON boolean');
    } else {
        is_deeply($channels, [], 'unsupported service types are discarded');
    }
    if ($type == 0x0c) {
        ($channels, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 192);
        is_deeply($channels, [], 'data services are disabled by default');
    }
}
my $emptyDesc = pack('CCCCC', 0x48, 3, 1, 0, 0);
FHEMCMS::SatPsi::collect(\%scan, 17, section(0x42, 123, pack('nC', 1, 0xff)
    . pack('nCn', 42, 0xfc, 0x8000 | length($emptyDesc)) . $emptyDesc));
($channels, $channelError) = FHEMCMS::SatPsi::channels(\%scan, 192);
is_deeply($channels, [], 'nameless service discarded even if its PAT and PMT exist');
is(FHEMCMS::SatPsi::name("\x05 M\xfcnchen "), "M\x{fc}nchen", 'DVB ISO-8859 selector and trimming supported');

done_testing();
