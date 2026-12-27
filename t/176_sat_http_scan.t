use strict;
use warnings;
use Test::More;
use Socket qw(AF_UNIX SOCK_STREAM PF_UNSPEC);
use File::Spec;
use FindBin;

require "$FindBin::Bin/../FHEM/lib/FHEMCMS/SatPsi.pm";
require "$FindBin::Bin/../FHEM/lib/FHEMCMS/SatHttp.pm";

our %selectlist;
my %timers;
sub FHEMCMS_NetworkProbePrivateIp { return $_[0] eq '192.168.1.2'; }
sub InternalTimer { $timers{$_[2]} = $_[0]; return; }
sub RemoveInternalTimer { delete $timers{$_[0]}; return; }

sub section {
    my ($table, $extension, $body, $number, $last) = @_;
    my $length = length($body) + 9;
    my $data = pack('CCCnCCC', $table, 0xb0 | ($length >> 8),
        $length & 255, $extension, 0xc1, $number // 0, $last // 0) . $body;
    return $data . pack('N', FHEMCMS::SatPsi::crc32($data));
}

sub ts {
    my ($pid, $section, $counter) = @_;
    my $payload = "\0$section";
    my $padding = 183 - length($payload);
    return pack('CCCC', 0x47, 0x40 | ($pid >> 8), $pid & 255, 0x30 | ($counter // 0))
        . chr($padding) . ("\0" x $padding) . $payload;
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
my $transponder = {src => 1, freq => 11494, pol => 'h', msys => 'dvbs2',
    mtype => '8psk', sr => 22000, position => 192, fec => '23'};
my @peers;
my @result;
{
    no warnings 'redefine';
    local *IO::Socket::INET::new = sub {
        socketpair(my $client, my $server, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
        push(@peers, $server);
        return $client;
    };
    my ($request, $error) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder,
        sub { @result = @_; });
    is($error, undef, 'HTTP scan starts');
    cmp_ok($timers{$request} - Time::HiRes::time(), '>', 4, 'initial probe allows at least four seconds');
    cmp_ok($timers{$request} - Time::HiRes::time(), '<=', 5, 'initial probe is bounded to five seconds');
    is(scalar(keys %selectlist), 1, 'socket registered');
    like($request->{NAME}, qr/\AFHEMCMS_SatHttp:HASH\(0x[0-9a-f]+\)\z/i,
        'registered socket has a FHEM selectlist name');
    FHEMCMS_SatHttpWrite($request);
    sysread($peers[0], my $query, 8192);
    like($query, qr{^GET /\?src=1&freq=11494.*&fec=23.*&pids=0,16,17 HTTP/1\.0\r\n}, 'initial HTTP query');
    syswrite($peers[0], "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n"
        . ts(0, $pat) . ts(16, $nit) . ts(17, $sdt));
    FHEMCMS_SatHttpRead($request);
    is(scalar(keys %{$request->{psi}{pids}}), 1, 'PAT read despite Content-Length zero');
    cmp_ok($timers{$request} - Time::HiRes::time(), '>', 2, 'valid TS extends deadline for table collection');
    FHEMCMS_SatHttpTimeout($request);
    is(scalar(@peers), 2, 'PMT phase opens a new connection');
    FHEMCMS_SatHttpWrite($request);
    sysread($peers[1], $query, 8192);
    like($query, qr/pids=0,16,17,100 HTTP\/1\.0/, 'requests discovered PMT');
    syswrite($peers[1], "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n"
        . ts(0, $pat) . ts(16, $nit) . ts(17, $sdt) . ts(100, $pmt));
    FHEMCMS_SatHttpRead($request);
    is($result[0][0]{name}, 'Test', 'complete tables finish without waiting for timeout');
    FHEMCMS_SatHttpTimeout($request);
    is($result[1], undef, 'scan completed without error');
    is($result[0][0]{name}, 'Test', 'channel extracted');
    is($result[0][0]{pmt}, 100, 'PMT retained');
    is(scalar(keys %selectlist), 0, 'socket removed on completion');
    is(scalar(keys %timers), 0, 'timer removed on completion');

    @result = ();
    my $sharedPat = section(0, 123, pack('nnnn', 42, 0xe064, 43, 0xe064));
    my $sharedSdt = section(0x42, 123, pack('nC', 1, 0xff)
        . pack('nCn', 42, 0xfc, 0x8000 | length($descriptor)) . $descriptor
        . pack('nCn', 43, 0xfc, 0x8000 | length($descriptor)) . $descriptor);
    my $otherPmt = section(2, 43, pack('nn', 0xe067, 0xf000)
        . pack('Cnn', 0x1b, 0xe067, 0xf000) . pack('Cnn', 0x0f, 0xe068, 0xf000));
    my ($shared) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder, sub { @result = @_; });
    FHEMCMS_SatHttpWrite($shared);
    sysread($peers[-1], $query, 8192);
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n"
        . ts(0, $sharedPat) . ts(16, $nit) . ts(17, $sharedSdt));
    FHEMCMS_SatHttpRead($shared);
    FHEMCMS_SatHttpTimeout($shared);
    FHEMCMS_SatHttpWrite($shared);
    sysread($peers[-1], $query, 8192);
    like($query, qr/pids=0,16,17,100 HTTP\/1\.0/, 'shared PMT PID is requested exactly once');
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n" . ts(0, $sharedPat)
        . ts(16, $nit) . ts(17, $sharedSdt) . ts(100, $pmt) . ts(100, $otherPmt, 1));
    FHEMCMS_SatHttpRead($shared);
    is($result[1], undef, 'HTTP scan accepts two PMTs on one PID');
    is_deeply([map { [$_->{serviceId}, $_->{pmt}, $_->{vpid}] } @{$result[0]}],
        [[42, 100, 101], [43, 100, 103]], 'HTTP scan retains the correct streams for each service');

    @result = ();
    my ($changingNit) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder, sub { @result = @_; });
    FHEMCMS_SatHttpWrite($changingNit);
    sysread($peers[-1], $query, 8192);
    my $nitBody = pack('nn', 0xf000, 0xf000 | length($transport)) . $transport;
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n" . ts(0, $pat)
        . ts(16, section(0x40, 1, $nitBody, 0, 1)) . ts(17, $sdt));
    FHEMCMS_SatHttpRead($changingNit);
    syswrite($peers[-1], ts(16, section(0x40, 2, $nitBody, 0, 1), 1));
    FHEMCMS_SatHttpRead($changingNit);
    is($changingNit->{nitChanges}, 1, 'counts changes of the actual NIT during a probe');
    FHEMCMS_SatHttpTimeout($changingNit);
    FHEMCMS_SatHttpWrite($changingNit);
    sysread($peers[-1], $query, 8192);
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n"
        . ts(0, $pat) . ts(17, $sdt) . ts(100, $pmt));
    FHEMCMS_SatHttpRead($changingNit);
    FHEMCMS_SatHttpTimeout($changingNit);
    like($result[1], qr/Unvollstaendige nit/, 'incomplete NIT remains a scan failure');
    is_deeply($changingNit->{nitDiagnostic}, {received => 1, expected => 2, changes => 1, reason => 'timeout'},
        'NIT diagnostics distinguish partial sections, changes and timeout');

    for my $reason (qw(eof limit)) {
        my %withoutNit;
        FHEMCMS::SatPsi::collect(\%withoutNit, 0, $pat);
        FHEMCMS::SatPsi::collect(\%withoutNit, 17, $sdt);
        FHEMCMS::SatPsi::collect(\%withoutNit, 100, $pmt);
        @result = ();
        my $missing = {phase => 1, psi => \%withoutNit, transponder => $transponder,
            callback => sub { @result = @_; }};
        FHEMCMS_SatHttpPhaseDone($missing, $reason);
        like($result[1], qr/Unvollstaendige nit/, "missing NIT still fails at $reason");
        is_deeply($missing->{nitDiagnostic}, {received => 0, expected => 0, changes => 0, reason => $reason},
            "missing NIT and $reason are distinguishable");
    }

    @result = ();
    my $inheritedTransponder = {%{$transponder}, expectedTransportId => 123, expectedNetworkId => 1};
    my ($inherited) = FHEMCMS_SatHttpStart('192.168.1.2', $inheritedTransponder, sub { @result = @_; });
    FHEMCMS_SatHttpWrite($inherited);
    sysread($peers[-1], $query, 8192);
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n" . ts(0, $pat) . ts(17, $sdt) . ts(0, $pat));
    FHEMCMS_SatHttpRead($inherited);
    FHEMCMS_SatHttpTimeout($inherited);
    FHEMCMS_SatHttpWrite($inherited);
    sysread($peers[-1], $query, 8192);
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n" . ts(0, $pat) . ts(17, $sdt) . ts(100, $pmt));
    FHEMCMS_SatHttpRead($inherited);
    is(scalar(@result), 0, 'HTTP scan waits for a local NIT before using inherited confirmation');
    FHEMCMS_SatHttpTimeout($inherited);
    is($result[1], undef, 'HTTP scan succeeds with matching inherited confirmation');
    is($result[0][0]{serviceId}, 42, 'HTTP fallback uses the actual PAT, SDT and PMT');
    ok($result[3], 'HTTP fallback reports inherited confirmation');
    is_deeply($result[2], [], 'missing NIT cannot invent further transponders');

    for my $case (
        ['HTTP error', "HTTP/1.1 403 Forbidden\r\n\r\n", qr/HTTP-Antwort/],
        ['chunked encoding', "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n", qr/HTTP-Antwort/],
        ['encoded content', "HTTP/1.1 200 OK\r\nContent-Encoding: gzip\r\n\r\n", qr/HTTP-Antwort/],
        ['oversized header', 'x' x 16385, qr/HTTP-Header/],
    ) {
        @result = ();
        my ($current, $start_error) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder,
            sub { @result = @_; });
        is($start_error, undef, "$case->[0]: starts");
        FHEMCMS_SatHttpWrite($current);
        sysread($peers[-1], $query, 8192);
        my $response = $case->[1];
        while (length($response)) {
            my $part = substr($response, 0, 4096, '');
            syswrite($peers[-1], $part);
            FHEMCMS_SatHttpRead($current);
        }
        like($result[1], $case->[2], "$case->[0]: reports error");
        is(scalar(keys %selectlist), 0, "$case->[0]: socket removed");
        is(scalar(keys %timers), 0, "$case->[0]: timer removed");
    }

    @result = ();
    my ($fragmented) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder,
        sub { @result = @_; });
    FHEMCMS_SatHttpWrite($fragmented);
    sysread($peers[-1], $query, 8192);
    syswrite($peers[-1], "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n");
    FHEMCMS_SatHttpRead($fragmented);
    is(scalar(@result), 0, 'fragmented header waits for terminator');
    syswrite($peers[-1], "\r\njunk" . ts(0, $pat) . ts(16, $nit) . ts(17, $sdt));
    FHEMCMS_SatHttpRead($fragmented);
    is(scalar(keys %{$fragmented->{psi}{pids}}), 1, 'fragmented header and unaligned data accepted');
    FHEMCMS_SatHttpFinish($fragmented, 'abgebrochen');
    FHEMCMS_SatHttpFinish($fragmented, 'erneut');
    is($result[1], 'abgebrochen', 'finish callback is called only once');
    is(scalar(keys %selectlist), 0, 'cancelled socket removed');
    is(scalar(keys %timers), 0, 'cancelled timer removed');

    @result = ();
    my ($incomplete) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder,
        sub { @result = @_; });
    FHEMCMS_SatHttpWrite($incomplete);
    sysread($peers[-1], $query, 8192);
    FHEMCMS_SatHttpTimeout($incomplete);
    like($result[1], qr/PAT-\/SDT-Daten innerhalb von 5 Sekunden/, 'timeout reports missing SI, not disconnected source');
    is(scalar(keys %selectlist), 0, 'timed-out socket removed');
    is(scalar(keys %timers), 0, 'timed-out timer removed');

    @result = ();
    my ($nullOnly) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder,
        sub { @result = @_; });
    FHEMCMS_SatHttpWrite($nullOnly);
    sysread($peers[-1], $query, 8192);
    my $nullPacket = pack('CCCC', 0x47, 0x1f, 0xff, 0x10) . ("\xff" x 184);
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n" . ($nullPacket x 3));
    FHEMCMS_SatHttpRead($nullOnly);
    ok(!$nullOnly->{probe}, 'null packets do not confirm a PAT or SDT');
    cmp_ok($timers{$nullOnly} - Time::HiRes::time(), '>', 4, 'null packets do not shorten the probe deadline');
    is($nullOnly->{bytes}, 0, 'null packets do not exhaust the probe data budget');
    for (1 .. 280) {
        syswrite($peers[-1], $nullPacket x 10);
        FHEMCMS_SatHttpRead($nullOnly);
    }
    is(scalar(@result), 0, 'more than the data budget of null packets does not abort early');
    is($nullOnly->{bytes}, 0, 'null packets remain excluded from the probe data budget');
    FHEMCMS_SatHttpTimeout($nullOnly);
    like($result[1], qr/PAT-\/SDT-Daten innerhalb von 5 Sekunden/, 'null-only transport reports missing SI');

    @result = ();
    my ($limited) = FHEMCMS_SatHttpStart('192.168.1.2', $transponder,
        sub { @result = @_; });
    FHEMCMS_SatHttpWrite($limited);
    sysread($peers[-1], $query, 8192);
    syswrite($peers[-1], "HTTP/1.0 200 OK\r\n\r\n");
    FHEMCMS_SatHttpRead($limited);
    for (1 .. 125) {
        syswrite($peers[-1], 'x' x 4096);
        FHEMCMS_SatHttpRead($limited);
    }
    like($result[1], qr/PAT/, 'data limit stops a stream without valid transport packets');
    is($limited->{bytes}, 512000, 'stream is stopped at the configured data limit');
    is(scalar(keys %selectlist), 0, 'limited socket removed');
    is(scalar(keys %timers), 0, 'limited timer removed');
}
close($_) for @peers;

my ($invalid, $error) = FHEMCMS_SatHttpStart('8.8.8.8', $transponder, sub {});
like($error, qr/private/, 'public address rejected');
{
    no warnings qw(redefine once);
    my $opened;
    local *main::FHEMCMS_SatHttpOpen = sub { $opened = $_[0]; return undef; };
    my ($request, $openError) = FHEMCMS_SatHttpStart('192.168.1.2',
        {%{$transponder}, src => 4, position => 282, freq => 11778, pol => 'v',
            msys => 'dvbs', mtype => 'qpsk', sr => 27500, fec => '23'}, sub {});
    is($openError, undef, 'HTTP scan accepts Astra 28.2 on source four');
    is($opened->{transponder}{src}, 4, 'HTTP scan retains selected source');
    (undef, $openError) = FHEMCMS_SatHttpStart('192.168.1.2',
        {%{$transponder}, src => 5, position => 282}, sub {});
    like($openError, qr/Transponderparameter/, 'HTTP scan rejects unsupported source');
}
done_testing();