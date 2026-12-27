use strict;
use warnings;
use Test::More;
use JSON::PP ();
use IO::Socket::INET;
use Socket qw(AF_UNIX SOCK_STREAM PF_UNSPEC);
use Time::HiRes ();
use lib './FHEM/lib';
use FHEMCMS::SatRtsp;

sub FHEMCMS_NetworkProbePrivateIp { return $_[0] eq '127.0.0.1'; }
sub section {
    my ($table, $extension, $body) = @_;
    my $length = length($body) + 9;
    my $data = pack('CCCnCCC', $table, 0xb0 | ($length >> 8), $length & 255, $extension, 0xc1, 0, 0) . $body;
    return $data . pack('N', FHEMCMS::SatPsi::crc32($data));
}
sub ts {
    my ($pid, $section) = @_;
    my $payload = "\0$section";
    my $padding = 183 - length($payload);
    return pack('CCCC', 0x47, 0x40 | ($pid >> 8), $pid & 255, 0x30)
        . chr($padding) . ("\0" x $padding) . $payload;
}
sub read_request {
    my ($socket) = @_;
    my $request = '';
    while ($request !~ /\r\n\r\n/) {
        my $read = sysread($socket, my $part, 1024);
        return '' if (!defined($read) || !$read);
        $request .= $part;
    }
    return $request;
}
{
    my ($rtp, $rtcp, $error) = FHEMCMS::SatRtsp::_udp_pair();
    is($error, undef, 'opens a real UDP port pair');
    is($rtp->sockport % 2, 0, 'real RTP port is even');
    is($rtcp->sockport, $rtp->sockport + 1, 'real RTCP port follows RTP');
    close($rtp); close($rtcp);
}
{
    my $new = IO::Socket::INET->can('new');
    no warnings qw(redefine);
    local *IO::Socket::INET::new = sub {
        my ($class, %options) = @_;
        if (!exists($options{LocalPort})) {
            my $socket = $new->($class, Proto => 'udp');
            ok(defined($socket), 'creates an unbound UDP socket');
            return $socket;
        }
        return $new->($class, %options);
    };
    my ($rtp, $rtcp, $error) = FHEMCMS::SatRtsp::_udp_pair();
    is($error, undef, 'binds an initially unbound UDP socket');
    cmp_ok($rtp->sockport, '>', 0, 'unbound socket receives a real port');
    is($rtp->sockport % 2, 0, 'bound RTP port is even');
    is($rtcp->sockport, $rtp->sockport + 1, 'bound RTCP port follows RTP');
    close($rtp); close($rtcp);
}
for my $firstOdd (0, 1) {
    my ($even, $odd);
    for (1 .. 100) {
        my $candidate = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1', LocalPort => 0) or die $!;
        my $port = $candidate->sockport;
        my $neighbor = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1',
            LocalPort => $port % 2 ? $port - 1 : $port + 1);
        if ($neighbor) {
            ($even, $odd) = $port % 2 ? ($neighbor, $candidate) : ($candidate, $neighbor);
            last;
        }
        close($candidate);
    }
    die 'No free UDP port pair' if (!$even || !$odd);
    my ($first, $second) = $firstOdd ? ($odd, $even) : ($even, $odd);
    my @ports;
    {
        no warnings qw(redefine);
        local *FHEMCMS::SatRtsp::_udp_socket = sub { return ($first, undef); };
        local *IO::Socket::INET::new = sub {
            my ($class, %options) = @_;
            push @ports, $options{LocalPort};
            return $second;
        };
        my ($rtp, $rtcp, $error) = FHEMCMS::SatRtsp::_udp_pair();
        is($error, undef, 'opens port pair when initial port is ' . ($firstOdd ? 'odd' : 'even'));
        is($rtp->sockport % 2, 0, 'RTP port is even');
        is($rtcp->sockport, $rtp->sockport + 1, 'RTCP port directly follows RTP');
        is($ports[0], $firstOdd ? $rtp->sockport : $rtcp->sockport,
            'requests the corresponding adjacent port');
        close($rtp); close($rtcp);
    }
}
my $pat = section(0, 123, pack('nn', 42, 0xe064));
my $pmt = section(2, 42, pack('nn', 0xe065, 0xf000)
    . pack('Cnn', 0x1b, 0xe065, 0xf000) . pack('Cnn', 0x0f, 0xe066, 0xf000));
my $service = pack('CCC', 1, 0, 4) . 'Test';
my $descriptor = pack('CC', 0x48, length($service)) . $service;
my $sdt = section(0x42, 123, pack('nC', 1, 0xff)
    . pack('nCn', 42, 0xfc, 0x8000 | length($descriptor)) . $descriptor);
my $satellite = pack('CC', 0x43, 11) . pack('H*', '0114940001928602200003');
my $transport = pack('nnn', 123, 1, 0xf000 | length($satellite)) . $satellite;
my $nit = section(0x40, 1, pack('nn', 0xf000, 0xf000 | length($transport)) . $transport);
my $rtp = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1', LocalPort => 0) or die $!;
my $rtcp = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1', LocalPort => 0) or die $!;
my $targetPort = $rtp->sockport;
socketpair(my $client, my $server, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
my $child = fork();
die $! if (!defined($child));
if (!$child) {
    close($client);
    my $setup = read_request($server);
    exit(1) if ($setup !~ /\ASETUP .*pids=all RTSP\/1\.0/);
    syswrite($server, "RTSP/1.0 200 OK\r\nCSeq: 1\r\nSession: test\r\ncom.ses.streamID: 9\r\n"
        . "Transport: RTP/AVP;unicast;client_port=$targetPort-" . ($targetPort + 1) . "\r\n\r\n");
    my $play = read_request($server);
    exit(2) if ($play !~ /\APLAY rtsp:\/\/127\.0\.0\.1:554\/stream=9 RTSP\/1\.0/);
    syswrite($server, "RTSP/1.0 200 OK\r\nCSeq: 2\r\n\r\n");
    my $sender = IO::Socket::INET->new(Proto => 'udp', PeerAddr => '127.0.0.1', PeerPort => $targetPort) or exit(3);
    my $sequence = 0;
    for my $item ([0, $pat], [17, $sdt], [16, $nit], [100, $pmt]) {
        $sender->send(pack('CCnNN', 0x80, 33, $sequence++, 1, 2) . ts(@{$item}));
    }
    my $teardown = read_request($server);
    exit(4) if ($teardown !~ /\ATEARDOWN .* RTSP\/1\.0/);
    syswrite($server, "RTSP/1.0 200 OK\r\nCSeq: 3\r\n\r\n");
    close($sender); close($server);
    exit(0);
}
close($server);
{
    no warnings qw(redefine once);
    local *FHEMCMS::SatRtsp::_udp_pair = sub { return ($rtp, $rtcp, undef); };
    local *FHEMCMS::SatRtsp::_connect = sub { return $client; };
    my ($channels, $error, $transponders) = FHEMCMS::SatRtsp::scan_transponder('127.0.0.1',
        {src => 1, freq => 11494, pol => 'h', msys => 'dvbs2', mtype => '8psk', sr => 22000, position => 192}, 5);
    is($error, undef, 'scans a mock SAT>IP transport over RTSP and RTP');
    is_deeply($channels, [{name => 'Test', serviceId => 42, kind => 'tv',
        type => 'tv', quality => 'sd', encrypted => JSON::PP::false,
        pmt => 100, apid => 102, vpid => 101}], 'returns SI-verified FTA television service');
    ok(JSON::PP::is_bool($channels->[0]{encrypted}) && !$channels->[0]{encrypted},
        'FTA classification remains a JSON boolean over RTSP');
    is($transponders->[0]{freq}, 11494, 'returns NIT tuning data for subsequent scans');
}
waitpid($child, 0);
is($? >> 8, 0, 'performs RTSP setup, play and tuner teardown');

my $inheritedRtp = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1', LocalPort => 0) or die $!;
my $inheritedRtcp = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1', LocalPort => 0) or die $!;
my $inheritedPort = $inheritedRtp->sockport;
socketpair(my $inheritedClient, my $inheritedServer, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
my $inheritedChild = fork();
die $! if (!defined($inheritedChild));
if (!$inheritedChild) {
    close($inheritedClient);
    my $setup = read_request($inheritedServer);
    exit(1) if ($setup !~ /\ASETUP .*pids=all RTSP\/1\.0/);
    syswrite($inheritedServer, "RTSP/1.0 200 OK\r\nCSeq: 1\r\nSession: test\r\n"
        . "Transport: RTP/AVP;unicast;client_port=$inheritedPort-" . ($inheritedPort + 1) . "\r\n\r\n");
    exit(2) if (read_request($inheritedServer) !~ /\APLAY /);
    syswrite($inheritedServer, "RTSP/1.0 200 OK\r\nCSeq: 2\r\n\r\n");
    my $sender = IO::Socket::INET->new(Proto => 'udp', PeerAddr => '127.0.0.1', PeerPort => $inheritedPort) or exit(3);
    my $sequence = 0;
    for my $item ([0, $pat], [17, $sdt], [100, $pmt]) {
        $sender->send(pack('CCnNN', 0x80, 33, $sequence++, 1, 2) . ts(@{$item}));
    }
    exit(4) if (read_request($inheritedServer) !~ /\ATEARDOWN /);
    syswrite($inheritedServer, "RTSP/1.0 200 OK\r\nCSeq: 3\r\n\r\n");
    close($sender); close($inheritedServer);
    exit(0);
}
close($inheritedServer);
{
    no warnings qw(redefine once);
    local *FHEMCMS::SatRtsp::_udp_pair = sub { return ($inheritedRtp, $inheritedRtcp, undef); };
    local *FHEMCMS::SatRtsp::_connect = sub { return $inheritedClient; };
    my ($found, $error, $transponders, $inherited) = FHEMCMS::SatRtsp::scan_transponder('127.0.0.1',
        {src => 1, freq => 11494, pol => 'h', msys => 'dvbs2', mtype => '8psk', sr => 22000,
            position => 192, expectedTransportId => 123, expectedNetworkId => 1}, 1);
    is($error, undef, 'RTSP accepts a matching inherited transport after waiting for local NIT');
    is($found->[0]{serviceId}, 42, 'RTSP fallback uses observed program data');
    is_deeply($transponders, [], 'RTSP fallback does not invent additional transponders');
    ok($inherited, 'RTSP reports inherited confirmation');
}
waitpid($inheritedChild, 0);
is($? >> 8, 0, 'RTSP fallback performs teardown');

my $cancelRtp = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1', LocalPort => 0) or die $!;
my $cancelRtcp = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '127.0.0.1', LocalPort => 0) or die $!;
my $cancelPort = $cancelRtp->sockport;
socketpair(my $cancelClient, my $cancelServer, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
my $cancelChild = fork();
die $! if (!defined($cancelChild));
if (!$cancelChild) {
    close($cancelClient);
    my $setup = read_request($cancelServer);
    exit(1) if ($setup !~ /\ASETUP /);
    syswrite($cancelServer, "RTSP/1.0 200 OK\r\nCSeq: 1\r\nSession: test\r\n"
        . "Transport: RTP/AVP;unicast;client_port=$cancelPort-" . ($cancelPort + 1) . "\r\n\r\n");
    my $play = read_request($cancelServer);
    exit(2) if ($play !~ /\APLAY /);
    syswrite($cancelServer, "RTSP/1.0 200 OK\r\nCSeq: 2\r\n\r\n");
    my $teardown = read_request($cancelServer);
    exit(3) if ($teardown !~ /\ATEARDOWN /);
    syswrite($cancelServer, "RTSP/1.0 200 OK\r\nCSeq: 3\r\n\r\n");
    close($cancelServer);
    exit(0);
}
close($cancelServer);
{
    no warnings qw(redefine once);
    local *FHEMCMS::SatRtsp::_udp_pair = sub { return ($cancelRtp, $cancelRtcp, undef); };
    local *FHEMCMS::SatRtsp::_connect = sub { return $cancelClient; };
    my $started = Time::HiRes::time();
    my ($channels, $error) = FHEMCMS::SatRtsp::scan_transponder('127.0.0.1',
        {src => 1, freq => 11494, pol => 'h', msys => 'dvbs2', mtype => '8psk', sr => 22000, position => 192},
        5, sub { Time::HiRes::time() - $started > 0.3 });
    like($error, qr/abgebrochen/, 'cancellation is surfaced as an error');
    ok(!defined($channels), 'cancellation does not report partial channels');
    cmp_ok(Time::HiRes::time() - $started, '<', 2, 'cancellation interrupts the receive wait promptly');
}
waitpid($cancelChild, 0);
is($? >> 8, 0, 'cancelled scan sends TEARDOWN');
{
    no warnings qw(redefine once);
    local *FHEMCMS::SatRtsp::_udp_pair = sub { return (undef, undef, 'TEST_SOCKET'); };
    my (undef, $error) = FHEMCMS::SatRtsp::scan_transponder('127.0.0.1',
        {src => 4, freq => 11778, pol => 'v', msys => 'dvbs', mtype => 'qpsk', sr => 27500, position => 282}, 5);
    is($error, 'TEST_SOCKET', 'RTSP validates Astra 28.2 and source four before opening sockets');
    (undef, $error) = FHEMCMS::SatRtsp::scan_transponder('127.0.0.1',
        {src => 5, freq => 11778, pol => 'v', msys => 'dvbs', mtype => 'qpsk', sr => 27500, position => 282}, 5);
    like($error, qr/Transponderparameter/, 'RTSP rejects source five');
}
done_testing();
