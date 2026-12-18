use strict;
use warnings;
use Test::More;
use Socket qw(AF_UNIX SOCK_STREAM PF_UNSPEC);

our (%attr, %defs, %selectlist, @FW_httpheader, $FW_chash, $FW_headerlines);
our %allowed;
our $config;

sub FHEMCMS_ValidName { defined($_[0]) && !ref($_[0]) && $_[0] =~ /\A[A-Za-z0-9_.-]{1,128}\z/ && $_[0] !~ /\A\.{1,2}\z/ }
sub Authorized { $allowed{$_[2]} // 0 }
sub FHEMCMS_CreateDataDir { return (undef, '/test'); }
sub FHEMCMS_ReadVersion5State { return ($config, undef); }
sub BlockingCall { return {pid => 'test'}; }
sub BlockingKill { return; }
sub InternalTimer { return; }
sub RemoveInternalTimer { return; }
sub HttpUtils_Close { my ($upstream) = @_; close($upstream->{conn}) if ($upstream->{conn}); delete($upstream->{FD}); delete($selectlist{$upstream}); }
sub TcpServer_Close { delete($_[0]{FD}); }
sub FW_addToWritebuffer { my ($client, $bytes, $callback) = @_; $client->{out} .= $bytes; $client->{callback} = $callback; return 1; }

require './FHEM/lib/FHEMCMS/SatStream.pm';

$defs{CMS} = {TYPE => 'FHEMCMS'};
$defs{Receiver} = {TYPE => 'ENIGMA2', URL => 'http://receiver.local:81/',
    READINGS => {servicereference => {VAL => '1:0:19:283D:3FB:1:C00000:0:0:0:'}}};
$config = {live => {pages => [{widgets => [{id => 'receiver', type => 'sat-receiver', device => 'Receiver'}]}]}};
%allowed = (get => 1, CMS => 1, Receiver => 1);
@FW_httpheader = ('GET /fhem/fhemcms-sat-stream/CMS/receiver HTTP/1.1');
$FW_headerlines = '';

for my $denied ('CMS', 'Receiver', 'get') {
    local $allowed{$denied} = 0;
    $FW_chash = {FD => 1, out => ''};
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/receiver');
    like($FW_chash->{out}, qr/\AHTTP\/1\.1 404 /, "denies missing $denied permission");
    is(scalar(keys %main::FHEMCMS_SAT_STREAMS), 0, 'denied request starts no stream');
}
$FW_chash = {FD => 1, out => ''};
FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/unknown');
like($FW_chash->{out}, qr/\AHTTP\/1\.1 404 /, 'denies unpublished widget');

$FW_chash = {FD => 1, out => ''};
FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/receiver');
my ($id) = keys %main::FHEMCMS_SAT_STREAMS;
ok(defined($id), 'authorized published receiver starts one bounded stream');
is($main::FHEMCMS_SAT_STREAMS{$id}{source}{port}, 8002, 'default stream uses receiver transcoding');
is(FHEMCMS_SatResolve('42|127.0.0.1'), '42|127.0.0.1', 'DNS worker returns numeric address');
is(FHEMCMS_SatResolve('42|bad;host'), '', 'DNS worker rejects command characters');
FHEMCMS_SatStreamClose($id);
ok(!defined($FW_chash->{FD}), 'closing stream closes client');
is(scalar(keys %main::FHEMCMS_SAT_STREAMS), 0, 'closing stream removes state');

{
    local $config->{live}{pages}[0]{widgets}[0]{streamMode} = 'original';
    $FW_chash = {FD => 1, out => ''};
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/receiver');
    my ($originalId) = keys %main::FHEMCMS_SAT_STREAMS;
    is($main::FHEMCMS_SAT_STREAMS{$originalId}{source}{port}, 8001, 'published original mode selects original stream');
    FHEMCMS_SatStreamClose($originalId);
}

my @clients;
for (1..2) {
    $FW_chash = {FD => 1, out => ''};
    push(@clients, $FW_chash);
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/receiver');
}
is(scalar(keys %main::FHEMCMS_SAT_STREAMS), 2, 'at most two streams may run');
$FW_chash = {FD => 1, out => ''};
FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/receiver');
like($FW_chash->{out}, qr/\AHTTP\/1\.1 404 /, 'additional stream is refused');
FHEMCMS_SatStreamClose($_) for keys %main::FHEMCMS_SAT_STREAMS;
ok(!grep(defined($_->{FD}), @clients), 'closing active streams releases both clients');

{
    local $attr{global}{proxy} = 'proxy.example:8080';
    $FW_chash = {FD => 1, out => ''};
    FHEMCMS_SatStreamEndpoint('/fhemcms-sat-stream/CMS/receiver');
    like($FW_chash->{out}, qr/\AHTTP\/1\.1 404 /, 'global HTTP proxy cannot redirect the receiver stream');
}

socketpair(my $reader, my $writer, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die "socketpair: $!";
my $client = {FD => 1, out => '', '.fhemcmsSatId' => 42};
my $upstream = {satId => 42, conn => $reader, FD => fileno($reader)};
$main::FHEMCMS_SAT_STREAMS{42} = {id => 42, client => $client, upstream => $upstream,
    headers => '', response => '', last => Time::HiRes::time()};
$selectlist{$upstream} = $upstream;
syswrite($writer, "HTTP/1.0 200 OK\r\nContent-Type: video/");
FHEMCMS_SatStreamRead($upstream);
is($client->{out}, '', 'waits for complete upstream headers');
syswrite($writer, "mpeg\r\n\r\n" . "\x47" x 188);
FHEMCMS_SatStreamRead($upstream);
like($client->{out}, qr/\AHTTP\/1\.1 200 OK\r\n/, 'forwards valid stream response');
like($client->{out}, qr/\r\n\r\n\x47{188}\z/, 'forwards binary transport packets');
ok(!exists($selectlist{$upstream}), 'pauses upstream until client buffer drains');
FHEMCMS_SatStreamDrain($client);
ok(exists($selectlist{$upstream}), 'resumes upstream after client buffer drains');
FHEMCMS_SatStreamClose(42);
close($writer);

socketpair(my $badReader, my $badWriter, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die "socketpair: $!";
my $badClient = {FD => 1, out => '', '.fhemcmsSatId' => 43};
my $badUpstream = {satId => 43, conn => $badReader, FD => fileno($badReader)};
$main::FHEMCMS_SAT_STREAMS{43} = {id => 43, client => $badClient, upstream => $badUpstream,
    headers => '', response => '', last => Time::HiRes::time()};
syswrite($badWriter, "HTTP/1.1 200 OK\r\nContent-Type: video/mpeg\r\nTransfer-Encoding: chunked\r\n\r\n");
FHEMCMS_SatStreamRead($badUpstream);
ok(!exists($main::FHEMCMS_SAT_STREAMS{43}), 'rejects unsupported chunked upstream');
is($badClient->{out}, '', 'invalid upstream headers reach no browser');
close($badWriter);

done_testing();