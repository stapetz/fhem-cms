use strict;
use warnings;
use Test::More;
use Socket qw(AF_UNIX SOCK_STREAM PF_UNSPEC);
use lib './FHEM/lib';
use FHEMCMS::SatRtsp;

my ($status, $value) = FHEMCMS::SatRtsp::response("RTSP/1.0 200 OK\r\nCSeq: 1\r\n", 1);
is($status, 'pending', 'waits for complete RTSP headers');
($status, $value) = FHEMCMS::SatRtsp::response("RTSP/1.0 200 OK\r\nCSeq: 1\r\nSession: abc;timeout=30\r\n\r\n", 1);
is($status, 'done', 'accepts successful matching RTSP response');
is($value->{session}, 'abc;timeout=30', 'extracts session');
($status, $value) = FHEMCMS::SatRtsp::response("RTSP/1.0 200 OK\r\nCSeq: 1\r\ncom.ses.streamID: 8\r\n\r\n", 1);
is($value->{'com.ses.streamid'}, 8, 'accepts SAT>IP stream ID header');
for my $invalid (
    "RTSP/1.0 302 Found\r\nCSeq: 1\r\n\r\n",
    "RTSP/1.0 200 OK\r\nCSeq: 2\r\n\r\n",
    "RTSP/1.0 200 OK\r\nCSeq: 1\r\nCSeq: 1\r\n\r\n",
    "RTSP/1.0 200 OK\r\nCSeq: 1\r\nContent-Length: 17000\r\n\r\n",
) {
    ($status, $value) = FHEMCMS::SatRtsp::response($invalid, 1);
    is($status, 'error', 'rejects invalid RTSP response');
}
my $ts = "\x47" . ("\0" x 187);
my $rtp = pack('CCnNN', 0x80, 33, 42, 1000, 123) . $ts;
my ($packet, $error) = FHEMCMS::SatRtsp::rtp($rtp);
is($error, undef, 'accepts MPEG-TS RTP payload');
is_deeply($packet, {sequence => 42, ssrc => 123, payload => $ts}, 'extracts sequence and transport packet');
my $extended = pack('CCnNN', 0xb1, 33, 43, 1000, 123)
    . pack('NnnN', 1, 0x1000, 1, 0x1234) . $ts . "\0\0\0\x04";
($packet, $error) = FHEMCMS::SatRtsp::rtp($extended);
is($packet->{payload}, $ts, 'handles CSRC, extension and padding');
for my $invalid ('', pack('CCnNN', 0x40, 33, 0, 0, 0) . $ts,
    pack('CCnNN', 0x80, 96, 0, 0, 0) . $ts,
    pack('CCnNN', 0x80, 33, 0, 0, 0) . substr($ts, 1),
    pack('CCnNN', 0xa0, 33, 0, 0, 0) . "\0") {
    (undef, $error) = FHEMCMS::SatRtsp::rtp($invalid);
    ok(defined($error), 'rejects invalid RTP data');
}
socketpair(my $client, my $server, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die "socketpair: $!";
my $pid = fork();
die "fork: $!" if (!defined($pid));
if (!$pid) {
    close($client);
    my $request = '';
    while ($request !~ /\r\n\r\n/) {
        my $read = sysread($server, my $part, 1024);
        exit(1) if (!defined($read) || !$read);
        $request .= $part;
    }
    exit(2) if ($request !~ /\ASETUP rtsp:\/\/192\.168\.1\.2:554\/\?src=1 RTSP\/1\.0\r\nCSeq: 1\r\n/);
    syswrite($server, "RTSP/1.0 200 OK\r\nCSeq: 1\r\n");
    syswrite($server, "Session: test\r\n\r\n");
    close($server);
    exit(0);
}
close($server);
my ($headers, $requestError) = FHEMCMS::SatRtsp::_request($client, 'SETUP',
    'rtsp://192.168.1.2:554/?src=1', 1, {Transport => 'RTP/AVP;unicast'});
is($requestError, undef, 'reads fragmented RTSP response over a socket');
is($headers->{session}, 'test', 'returns response headers from socket');
close($client);
waitpid($pid, 0);
is($? >> 8, 0, 'sends correctly framed RTSP request');
done_testing();
