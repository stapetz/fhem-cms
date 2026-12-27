use strict;
use warnings;
use Test::More;
use JSON::PP ();
require './FHEM/01_FHEMCMS.pm';
our (%defs, %attr, %FW_webArgs, @FW_httpheader, $FW_chash, %FHEMCMS_SAT_STREAMS);

sub eit_section {
    my ($service, $body, $number) = @_;
    my $size = length($body) + 9;
    my $bytes = pack('CCCnCCC', 0x4e, 0xb0 | ($size >> 8), $size & 255,
        $service, 0xc1, $number // 0, 1) . $body;
    return $bytes . pack('N', FHEMCMS::SatPsi::crc32($bytes));
}
sub bcd { return int($_[0] / 10) * 16 + $_[0] % 10; }
sub event {
    my ($start, $title, $description) = @_;
    my $text = 'deu' . chr(length($title)) . $title . chr(length($description)) . $description;
    my $descriptor = pack('CC', 0x4d, length($text)) . $text;
    return pack('nnC6n', 1, int($start / 86400) + 40587,
        bcd(int($start % 86400 / 3600)), bcd(int($start % 3600 / 60)), bcd($start % 60),
        1, 0, 0, 0x8000 | length($descriptor)) . $descriptor;
}
my $now = time();
my $eit = eit_section(42, pack('nnCC', 123, 1, 1, 0x4e) . event($now - 60, 'Jetzt', 'Beschreibung'));
my ($parsed, $error) = FHEMCMS::SatPsi::eit($eit, 42);
is($error, undef, 'parses present EIT');
is_deeply($parsed->{events}[0], {id => 1, start => $now - 60, duration => 3600,
    title => 'Jetzt', description => 'Beschreibung', language => 'deu'}, 'preserves title, description and UTC times');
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
    is(scalar(keys %FHEMCMS_SAT_STREAMS), 2, 'metadata allocates no stream or tuner');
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
