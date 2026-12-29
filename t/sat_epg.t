use strict;
use warnings;
use Test::More;
use JSON::PP ();
require './FHEM/01_FHEMCMS.pm';
our (%defs, %attr, %FW_webArgs, @FW_httpheader, $FW_chash, %FHEMCMS_SAT_STREAMS,
    %FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE, %FHEMCMS_SAT_ENIGMA_EPG_CACHE);

sub eit_section {
    my ($service, $body, $number) = @_;
    my $size = length($body) + 9;
    my $bytes = pack('CCCnCCC', 0x4e, 0xb0 | ($size >> 8), $size & 255,
        $service, 0xc1, $number // 0, 1) . $body;
    return $bytes . pack('N', FHEMCMS::SatPsi::crc32($bytes));
}
sub bcd { return int($_[0] / 10) * 16 + $_[0] % 10; }
{
    local $ENV{TZ} = 'Europe/Berlin';
    POSIX::tzset();
    my $localEvent = {start => 1774744200, duration => 7200};
    FHEMCMS_SatEpgLocalTimes($localEvent);
    is($localEvent->{localStart}, '2026-03-29 01:30', 'formats server-local start before DST');
    is($localEvent->{localEnd}, '2026-03-29 04:30', 'formats server-local end after DST');
}
POSIX::tzset();
sub event {
    my ($start, $title, $description) = @_;
    my $text = 'deu' . chr(length($title)) . $title . chr(length($description)) . $description;
    my $descriptor = pack('CC', 0x4d, length($text)) . $text;
    return pack('nnC6n', 1, int($start / 86400) + 40587,
        bcd(int($start % 86400 / 3600)), bcd(int($start % 3600 / 60)), bcd($start % 60),
        1, 0, 0, 0x8000 | length($descriptor)) . $descriptor;
}
my $serviceReference = '1:0:1:2:3:4:5:6:7:8:';
my $parsedChannels = FHEMCMS_SatEnigmaParseChannels({services => [
    {servicename => 'Favoriten', subservices => [
        {servicereference => $serviceReference, servicename => 'Das Erste HD'},
        {servicereference => 'invalid', servicename => 'Untrusted'},
        {servicereference => '1:0:1:3:3:4:5:6:7:8:', servicename => '<n/a>'},
    ]},
]}, 'tv');
is_deeply($parsedChannels, [{id => $serviceReference, name => 'Das Erste HD',
    bouquet => 'Favoriten', kind => 'tv'}], 'parses only valid, named ENIGMA2 service references');
{
    local $defs{Receiver} = {TYPE => 'ENIGMA2', URL => 'http://192.168.1.40/',
        READINGS => {servicereference => {VAL => '1:0:1:9:9:9:9:9:9:9:'}}};
    my $source = FHEMCMS_SatStreamSource('Receiver', 'transcoded', $serviceReference);
    is($source->{reference}, $serviceReference, 'streams the explicitly selected ENIGMA2 service');
    is($source->{port}, 8002, 'uses the transcoder for TV');
    is(FHEMCMS_SatStreamSource('Receiver', 'transcoded', '1:0:A:28D3:40F:1:C00000:0:0:0:')->{port},
        8001, 'streams radio without the transcoder');
}
{
    my $channel = sub { my ($n, $satellite, $name) = @_; return {id => "1:0:2:$n:1:1:$satellite:0:0:0:", name => $name} };
    my $tv = [$channel->(1, 'C00000', 'A'), $channel->(2, 'C00000', 'B'), $channel->(3, '11A0000', 'C')];
    my $radio = FHEMCMS_SatEnigmaReceivable([$channel->(4, '11C2FEA', 'Radio'), $channel->(5, '11A0000', 'Radio'),
        $channel->(6, 'C00000', 'radio'), $channel->(7, '11C2FEA', 'Fern')], $tv);
    is_deeply([map { $_->{id} } @{$radio}], [$channel->(6, 'C00000', '')->{id}],
        'keeps radio services once, preferring the main TV satellite');
}
{
    local $defs{Receiver} = {TYPE => 'ENIGMA2', URL => 'http://192.168.1.40/', READINGS => {}};
    my $source = FHEMCMS_SatStreamSource('Receiver', 'original', $serviceReference);
    FHEMCMS_SatEnigmaProbe($source, 'tracks');
    is_deeply($source->{probeChannel}, {serviceId => 2, decrypted => 1, kind => 'tv'},
        'probes the service of the selected reference');
    my ($pat) = FHEMCMS::SatPsi::pat(FHEMCMS_SatPat(2, 100));
    is_deeply($pat->{programs}, {2 => 100}, 'builds a PAT for a single service');
    my $streams = pack('Cnn', 0x1b, 0xe065, 0xf000)
        . pack('Cnn', 3, 0xe066, 0xf000) . pack('Cnn', 3, 0xe067, 0xf000);
    my $body = pack('nn', 0xe065, 0xf000) . $streams;
    my $pmt = pack('CCCnCCC', 2, 0xb0, length($body) + 9, 2, 0xc1, 0, 0) . $body;
    $pmt .= pack('N', FHEMCMS::SatPsi::crc32($pmt));
    my $packet = sub {
        my ($pid, $payload) = @_;
        return pack('CCCC', 0x47, 0x40 | ($pid >> 8), $pid & 255, 0x10) . "\0" . $payload
            . ("\xff" x (183 - length($payload)));
    };
    my $response;
    no warnings 'once';
    local *main::FW_addToWritebuffer = sub { $response = $_[1]; return 1 };
    local *main::RemoveInternalTimer = sub {};
    local *main::TcpServer_Close = sub {};
    local *main::HttpUtils_Close = sub {};
    require File::Temp;
    my $file = File::Temp->new();
    binmode($file);
    print {$file} "HTTP/1.0 200 OK\r\nContent-Type: video/mpeg\r\n\r\n",
        $packet->(0, FHEMCMS_SatPat(2, 100)), $packet->(100, $pmt), $packet->(102, ''), $packet->(103, ''),
        $packet->(0, FHEMCMS_SatPat(2, 100)), $packet->(100, $pmt);
    close($file);
    for my $selection ('tracks', 103) {
        $response = '';
        my $probe = FHEMCMS_SatStreamSource('Receiver', 'original', $serviceReference);
        FHEMCMS_SatEnigmaProbe($probe, $selection);
        open(my $upstream, '<:raw', $file->filename) or die $!;
        my $handle = {satId => 'enigma', conn => $upstream};
        local $main::FHEMCMS_SAT_STREAMS{enigma} = {id => 'enigma', source => $probe, client => {},
            headers => '', probeStarted => time(), probeBuffer => '', probePsi => {}, probeBytes => 0};
        FHEMCMS_SatStreamRead($handle);
        my ($result) = $response =~ /\r\n\r\n(.*)\z/s;
        if ($selection eq 'tracks') {
            my $info = JSON::PP->new->decode($result);
            is($info->{video}, 'h264', 'reports the video codec of the original stream');
            is_deeply([map { $_->{pid} } @{$info->{tracks}}], [102, 103], 'lists the ENIGMA2 audio tracks');
        } else {
            is(length($result), 4 * 188, 'continues on the same connection with the chosen track');
            my %pids = map { (unpack('n', substr($result, $_ * 188 + 1, 2)) & 0x1fff) => 1 } 0 .. 3;
            ok($pids{103}, 'relays the selected audio packets');
        }
    }
}
my $now = time();
my $eit = eit_section(42, pack('nnCC', 123, 1, 1, 0x4e) . event($now - 60, 'Jetzt', 'Beschreibung'));
my ($parsed, $error) = FHEMCMS::SatPsi::eit($eit, 42);
is($error, undef, 'parses present EIT');
is_deeply($parsed->{events}[0], {id => 1, start => $now - 60, duration => 3600,
    title => 'Jetzt', description => 'Beschreibung', language => 'deu'}, 'preserves title, description and UTC times');
my $extendedEvent = event($now, 'Film', 'Kurz');
my $part0 = "\x01deu\0" . chr(6) . 'Erster';
my $part1 = "\x11deu\0" . chr(6) . ' Teil.';
my $extendedDescriptors = pack('CC', 0x4e, length($part1)) . $part1
    . pack('CC', 0x4e, length($part0)) . $part0;
my $extendedFlags = unpack('n', substr($extendedEvent, 10, 2));
substr($extendedEvent, 10, 2) = pack('n', $extendedFlags + length($extendedDescriptors));
$extendedEvent .= $extendedDescriptors;
($parsed, $error) = FHEMCMS::SatPsi::eit(eit_section(42,
    pack('nnCC', 123, 1, 1, 0x4e) . $extendedEvent), 42);
is($error, undef, 'parses extended EPG descriptions');
is($parsed->{events}[0]{extendedDescription}, 'Erster Teil.', 'assembles extended description in descriptor order');
my $incomplete = event($now, 'Film', 'Kurz');
my $missingPart = pack('CC', 0x4e, length($part1)) . $part1;
my $incompleteFlags = unpack('n', substr($incomplete, 10, 2));
substr($incomplete, 10, 2) = pack('n', $incompleteFlags + length($missingPart));
$incomplete .= $missingPart;
(undef, $error) = FHEMCMS::SatPsi::eit(eit_section(42,
    pack('nnCC', 123, 1, 1, 0x4e) . $incomplete), 42);
like($error, qr/Unvollstaendige/, 'does not present an incomplete extended description as complete');
my ($other, $otherError) = FHEMCMS::SatPsi::eit($eit, 43);
ok(!defined($other) && !defined($otherError), 'ignores other service');
my $bad = $eit;
substr($bad, -1, 1) = chr(ord(substr($bad, -1, 1)) ^ 1);
(undef, $error) = FHEMCMS::SatPsi::eit($bad, 42);
like($error, qr/Pruefsumme/, 'rejects damaged EIT');
(undef, $error) = FHEMCMS::SatPsi::eit(eit_section(42, 'short'), 42);
like($error, qr/EIT/, 'rejects truncated EIT');
(undef, $error) = FHEMCMS::SatPsi::eit(eit_section(42,
    pack('nnCC', 123, 1, 1, 0x4e) . event($now, "\x15Bad\0", '')), 42);
like($error, qr/EPG-Text/, 'rejects control characters');
my ($text, $textError) = FHEMCMS::SatPsi::epg_text("\x10\0\x01M\xfcnchen");
is($text, "M\x{fc}nchen", 'decodes explicit Latin-1');
($text, $textError) = FHEMCMS::SatPsi::epg_text("\x15M\xc3\xbcnchen");
is($text, "M\x{fc}nchen", 'decodes explicit UTF-8');
(undef, $textError) = FHEMCMS::SatPsi::epg_text("\xff");
like($textError, qr/ISO-6937/, 'reports unsupported encoding rather than guessing');
($text, $textError) = FHEMCMS::SatPsi::epg_text("M\xc8unchen Stra\xfbe");
is($text, "M\x{fc}nchen Stra\x{df}e", 'decodes ISO-6937 umlauts and sharp s');
my $extra = pack('CC', 0x50, 250) . ('x' x 250);
my $largeBody = event($now, 'Test', '');
my $flags = unpack('n', substr($largeBody, 10, 2));
substr($largeBody, 10, 2) = pack('n', ($flags & 0xf000) | (($flags & 0xfff) + 5 * length($extra)));
$largeBody .= $extra x 5;
($parsed, $error) = FHEMCMS::SatPsi::eit(eit_section(42, pack('nnCC', 123, 1, 1, 0x4e) . $largeBody), 42);
is($error, undef, 'accepts EIT sections larger than PAT/PMT section limit');
my $badTime = event($now, 'Test', '');
substr($badTime, 4, 1) = "\xfa";
(undef, $error) = FHEMCMS::SatPsi::eit(eit_section(42, pack('nnCC', 123, 1, 1, 0x4e) . $badTime), 42);
like($error, qr/EPG-Zeit/, 'rejects malformed broadcast time');

my $stream = {id => 1, cms => 'CMS', widgetId => 'sat1', channelId => '0', scanRef => 'a' x 64,
    source => {host => '192.168.1.2'}, epgService => 42, epgStarted => $now,
    tsAligned => 1, tsBuffer => ''};
sub Log3 { }
my $packet = pack('CCCC', 0x47, 0x40, 18, 0x10) . "\0" . $eit;
$packet .= "\xff" x (188 - length($packet));
my ($output, $packetError) = FHEMCMS_SatStreamPackets($stream, $packet);
is($packetError, undef, 'EPG does not stop playback');
is($output, '', 'removes EIT packets from browser media');
is($stream->{epgEvents}{0}[0]{title}, 'Jetzt', 'stores EPG only in active stream');
my $following = eit_section(42, pack('nnCC', 123, 1, 1, 0x4e)
    . event($now + 3540, 'Danach', ''), 1);
my $followingPacket = pack('CCCC', 0x47, 0x40, 18, 0x11) . "\0" . $following;
$followingPacket .= "\xff" x (188 - length($followingPacket));
FHEMCMS_SatStreamPackets($stream, $followingPacket);
is($stream->{epgEvents}{1}[0]{title}, 'Danach', 'stores following section separately');
my $corruptPacket = pack('CCCC', 0x47, 0x40, 18, 0x12) . "\0" . $bad;
$corruptPacket .= "\xff" x (188 - length($corruptPacket));
($output, $packetError) = FHEMCMS_SatStreamPackets($stream, $corruptPacket);
is($packetError, undef, 'corrupt EPG never fails media stream');
like($stream->{epgError}, qr/Pruefsumme/, 'corrupt EPG produces explicit metadata error');
delete($stream->{epgError});

my $widget = {id => 'sat1', type => 'sat-receiver', sourceType => 'satip',
    satipHost => '192.168.1.2', satipScan => 'a' x 64};
$defs{CMS} = {TYPE => 'FHEMCMS'};
@FW_httpheader = ('GET / HTTP/1.1');
$FW_chash = {};
{
    no warnings qw(redefine once);
    local *main::Authorized = sub { 1 };
    local *main::FHEMCMS_CreateDataDir = sub { (undef, '.') };
    local *main::FHEMCMS_ReadVersion5State = sub { ({live => {pages => [{widgets => [$widget]}]}}, undef) };
    local *main::FHEMCMS_SatLiveChannels = sub { ($widget, [{serviceId => 42}], undef) };
    local *main::FW_addToWritebuffer = sub { die 'unexpected stream or rejected response'; };
    local *main::TcpServer_Close = sub { die 'unexpected close'; };
    $FHEMCMS_SAT_STREAMS{1} = $stream;
    $FHEMCMS_SAT_STREAMS{2} = {%{$stream}, id => 2, widgetId => 'other'};
    my ($type, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0&epg=now');
    my $response = JSON::PP->new->utf8->decode($body);
    is($type, 'application/json; charset=utf-8', 'metadata uses authorized endpoint');
    is($response->{current}{title}, 'Jetzt', 'returns current event even when both stream slots are occupied');
    is($response->{next}{title}, 'Danach', 'returns following event');
    $stream->{epgEvents}{0}[0]{description} = "Gr\x{fc}\x{df}e";
    (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0&epg=now');
    unlike($body, qr/[^\x00-\x7f]/, 'SAT>IP EPG JSON is ASCII-safe for FHEMWEB compression');
    is(JSON::PP->new->utf8->decode($body)->{current}{description}, "Gr\x{fc}\x{df}e",
        'SAT>IP EPG preserves decoded Unicode');
    like($response->{current}{localStart}, qr/\A\d{4}-\d\d-\d\d \d\d:\d\d\z/,
        'returns server-local start time');
    like($response->{next}{localEnd}, qr/\A\d{4}-\d\d-\d\d \d\d:\d\d\z/,
        'returns server-local next-event end time');
    is(scalar(keys %FHEMCMS_SAT_STREAMS), 2, 'metadata allocates no stream or tuner');
    {
        local $widget->{sourceType} = 'enigma2';
        local $widget->{device} = 'Receiver';
        my %readings = (eventtitle => 'Aktuell', eventstart => 1774744200,
            eventduration => 7200, eventdescription => 'Kurz',
            eventdescriptionextended => 'Ausfuehrlich', eventtitle_next => 'Danach',
            eventstart_next => 1774751400, eventduration_next => 1800);
        local *main::ReadingsVal = sub { $readings{$_[1]} // $_[2] };
        (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?epg=now');
        my $lr = JSON::PP->new->utf8->decode($body);
        is($lr->{current}{extendedDescription}, 'Ausfuehrlich', 'returns extended ENIGMA2 reading');
        is($lr->{next}{duration}, 1800, 'returns next ENIGMA2 event duration');
        like($lr->{current}{localEnd}, qr/\A\d{4}-\d\d-\d\d \d\d:\d\d\z/,
            'returns ENIGMA2 times in server timezone');
        $readings{eventtitle} = "M\xc3\xbcnchen";
        $readings{eventdescriptionextended} = "Tr\xc3\xa4nen";
        $readings{eventdescriptionextended_next} = "Themen:\xc2\x8a* N\xc3\xa4chste";
        (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?epg=now');
        $lr = JSON::PP->new->utf8->decode($body);
        is($lr->{current}{title}, "M\x{fc}nchen", 'decodes UTF-8 bytes from FHEM reading');
        is($lr->{current}{extendedDescription}, "Tr\x{e4}nen", 'preserves umlauts in description');
        is($lr->{next}{extendedDescription}, "Themen:\n* N\x{e4}chste", 'converts broadcast line breaks to newline');
        unlike($body, qr/[^\x00-\x7f]/, 'JSON stays ASCII-safe when FHEMWEB re-encodes gzip responses');
        $readings{eventtitle} = "Gr\x{fc}n";
        utf8::upgrade($readings{eventtitle});
        $readings{eventdescriptionextended_next} = "Themen:\x{8a}Weiter";
        utf8::upgrade($readings{eventdescriptionextended_next});
        (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?epg=now');
        $lr = JSON::PP->new->utf8->decode($body);
        is($lr->{current}{title}, "Gr\x{fc}n", 'preserves already decoded readings');
        is($lr->{next}{extendedDescription}, "Themen:\nWeiter", 'normalizes decoded broadcast line breaks');
        $readings{eventdescriptionextended} = "Bad\x01text";
        (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?epg=now');
        is(JSON::PP->new->utf8->decode($body)->{status}, 'error', 'reports invalid control characters explicitly');
        {
            local $defs{Receiver} = {TYPE => 'ENIGMA2', URL => 'http://receiver.local/',
                READINGS => {servicereference => {VAL => '1:0:1:9:9:9:9:9:9:9:'}}};
            local %FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE = ();
            local %FHEMCMS_SAT_ENIGMA_EPG_CACHE = ();
            my @requests;
            local *main::HttpUtils_NonblockingGet = sub { push(@requests, $_[0]); };
            (undef, $body) = FHEMCMS_SatEnigmaChannelsEndpoint(
                '/fhemcms-sat-enigma-channels/CMS/sat1');
            is(JSON::PP->new->utf8->decode($body)->{status}, 'pending',
                'channel endpoint starts nonblocking bouquet fetch');
            is(scalar(@requests), 2, 'requests TV services and the radio bouquet list');
            like($requests[0]{url}, qr{/web/getallservices\z}, 'requests OpenWebif TV services');
            like($requests[1]{url}, qr{/web/getservices\?sRef=1%3A7%3A2.*bouquets\.radio}, 'requests radio bouquets');
            my $service = sub {
                return "<e2service><e2servicereference>$_[0]</e2servicereference>"
                    . "<e2servicename>$_[1]</e2servicename></e2service>";
            };
            my $bouquet = sub {
                return "<e2bouquet><e2servicename>$_[0]</e2servicename><e2servicelist>$_[1]</e2servicelist></e2bouquet>";
            };
            $requests[0]{callback}->({code => 200}, '', '<e2servicelistrecursive>'
                . $bouquet->('TV &amp; Bouquet', $service->('1:64:1:0:0:0:0:0:0:0:', 'Marker')
                    . $service->($serviceReference, 'Sender TV'))
                . $bouquet->('Zweites Bouquet', $service->($serviceReference, 'Sender TV'))
                . '</e2servicelistrecursive>');
            $requests[1]{callback}->({code => 200}, '', '<e2servicelist>'
                . $service->('1:7:2:0:0:0:0:0:0:0:FROM BOUQUET &quot;radio.tv&quot;', 'Radio Bouquet')
                . '</e2servicelist>');
            is(scalar(@requests), 3, 'reads each radio bouquet');
            $requests[2]{callback}->({code => 200}, '', '<e2servicelist>'
                . $service->('1:0:1:3:3:4:5:6:7:8:', 'Sender Radio') . '</e2servicelist>');
            (undef, $body) = FHEMCMS_SatEnigmaChannelsEndpoint(
                '/fhemcms-sat-enigma-channels/CMS/sat1');
            my $channelResult = JSON::PP->new->utf8->decode($body);
            is($channelResult->{status}, 'done', 'returns fetched bouquet data');
            is_deeply([map { "$_->{kind}:$_->{bouquet}" } @{$channelResult->{channels}}],
                ['tv:TV & Bouquet', 'tv:Zweites Bouquet', 'radio:Radio Bouquet'],
                'keeps bouquet membership and service types');
            ok($FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE{Receiver}{expires} > time(),
                'caches bouquets for five minutes');

            @requests = ();
            %FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE = ();
            FHEMCMS_SatEnigmaChannelsEndpoint('/fhemcms-sat-enigma-channels/CMS/sat1');
            $requests[0]{callback}->({code => 200}, '', '<e2servicelistrecursive></e2servicelistrecursive>');
            $requests[1]{callback}->({code => 200}, '', '<e2servicelist>'
                . $service->('1:7:2:0:0:0:0:0:0:0:FROM BOUQUET &quot;radio.tv&quot;', 'Leer')
                . '</e2servicelist>');
            $requests[2]{callback}->({code => 200}, '', '<e2servicelist></e2servicelist>');
            like($requests[3]{url}, qr{/web/getservices\?sRef=.*type%20%3D%3D%202},
                'requests all radio services when the radio bouquets are empty');
            $requests[3]{callback}->({code => 200}, '', '<e2servicelist>'
                . $service->('1:0:2:4:3:4:5:6:7:8:', '10847V SID 0x7599')
                . $service->('1:0:2:5:3:4:5:6:7:8:', 'Freies Radio') . '</e2servicelist>');
            (undef, $body) = FHEMCMS_SatEnigmaChannelsEndpoint('/fhemcms-sat-enigma-channels/CMS/sat1');
            is_deeply([map { "$_->{bouquet}:$_->{name}" }
                grep { $_->{kind} eq 'radio' } @{JSON::PP->new->utf8->decode($body)->{channels}}],
                ['Alle Radiosender:Freies Radio'], 'offers named radio services without a bouquet');

            @requests = ();
            my $referenceQuery = $serviceReference;
            $referenceQuery =~ s/:/%3A/g;
            (undef, $body) = FHEMCMS_SatStreamEndpoint(
                "/fhemcms-sat-stream/CMS/sat1?channel=$referenceQuery&epg=now");
            is(JSON::PP->new->utf8->decode($body)->{status}, 'pending',
                'selected-sender EPG fetch begins asynchronously');
            like($requests[0]{url}, qr{/web/epgservice\?sRef=1%3A0%3A1%3A2%3A3%3A4%3A5%3A6%3A7%3A8%3A\z},
                'requests OpenWebif EPG for the selected service reference');
            my $epgNow = time();
            my $xmlEvent = sub {
                my %event = @_;
                return '<e2event>' . join('', map { "<$_>$event{$_}</$_>" } sort keys %event) . '</e2event>';
            };
            $requests[0]{callback}->({code => 200}, '', '<e2eventlist>'
                . $xmlEvent->(e2eventstart => $epgNow - 60, e2eventduration => 3600,
                    e2eventtitle => 'Senderbezogen', e2eventdescription => 'Kurz',
                    e2eventdescriptionextended => 'Ausführlich')
                . $xmlEvent->(e2eventstart => $epgNow + 3540, e2eventduration => 1800,
                    e2eventtitle => 'Danach', e2eventdescription => 'Nächste')
                . '</e2eventlist>');
            (undef, $body) = FHEMCMS_SatStreamEndpoint(
                "/fhemcms-sat-stream/CMS/sat1?channel=$referenceQuery&epg=now");
            my $epgResult = JSON::PP->new->utf8->decode($body);
            is($epgResult->{current}{title}, 'Senderbezogen', 'returns EPG for selected service, not main tuner');
            is($epgResult->{next}{duration}, 1800, 'returns selected service next-event duration');
            is($epgResult->{current}{extendedDescription}, "Ausf\x{fc}hrlich",
                'maps OpenWebif long description to EPG extended text');
            ok($epgResult->{current}{localStart} =~ /\A\d{4}-\d\d-\d\d \d\d:\d\d\z/,
                'formats selected-service event time in the FHEM timezone');
            is($FHEMCMS_SAT_ENIGMA_EPG_CACHE{"Receiver|$serviceReference"}{expires} - time() <= 30, 1,
                'caches selected-service EPG for at most 30 seconds');
        }
        local *main::Authorized = sub { $_[1] eq 'devicename' && $_[2] eq 'Receiver' ? 0 : 1 };
        my $rejected = '';
        local *main::FW_addToWritebuffer = sub { $rejected = $_[1]; return 1 };
        FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?epg=now');
        like($rejected, qr/404 Not Found/, 'rejects ENIGMA2 EPG without device authorization');
    }
    delete($stream->{epgEvents});
    (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0&epg=now');
    is(JSON::PP->new->utf8->decode($body)->{status}, 'pending', 'waits for EIT after start');
    $stream->{epgStarted} -= 30;
    (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0&epg=now');
    is(JSON::PP->new->utf8->decode($body)->{status}, 'unavailable', 'reports absent data');
    $stream->{epgError} = 'EPG-Text nicht lesbar';
    (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0&epg=now');
    is(JSON::PP->new->utf8->decode($body)->{status}, 'error', 'reports EPG parsing errors');
    $widget->{satipScan} = 'b' x 64;
    (undef, $body) = FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0&epg=now');
    is(JSON::PP->new->utf8->decode($body)->{status}, 'unavailable', 'never returns metadata for replaced channel list');
    {
        local *main::Authorized = sub { 0 };
        my $rejected = '';
        local *main::FW_addToWritebuffer = sub { $rejected = $_[1]; return 1; };
        FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0&epg=now');
        like($rejected, qr/404 Not Found/, 'metadata retains authorization checks');
        is(scalar(keys %FHEMCMS_SAT_STREAMS), 2, 'denied metadata never allocates resources');
    }
    for my $blocked ({serviceId => 42, kind => 'tv', encrypted => JSON::PP::true},
        {serviceId => 42, kind => 'data', encrypted => JSON::PP::false}) {
        local *main::FHEMCMS_SatLiveChannels = sub { ($widget, [$blocked], undef) };
        my $rejected = '';
        local *main::FW_addToWritebuffer = sub { $rejected = $_[1]; return 1; };
        local *main::TcpServer_Close = sub {};
        local *main::FHEMCMS_SatIPHttpSource = sub { die 'blocked service must never build stream source'; };
        FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/sat1?channel=0');
        like($rejected, qr/404 Not Found/, 'encrypted and data service rejected before stream connection');
        is(scalar(keys %FHEMCMS_SAT_STREAMS), 2, 'blocked service never consumes tuner or stream slot');
    }
}
done_testing();
