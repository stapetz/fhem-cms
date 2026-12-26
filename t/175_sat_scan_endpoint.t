use strict;
use warnings;
use Test::More;
use File::Temp qw(tempdir);
use JSON::PP ();
use MIME::Base64 qw(encode_base64 decode_base64);

require './FHEM/01_FHEMCMS.pm';
our (%defs, %attr, %FW_webArgs, @FW_httpheader, $FW_chash, $FW_wname, %FHEMCMS_SAT_SCAN_JOBS);
my $dir = tempdir(CLEANUP => 1);
my $widget = {id => 'sat1', type => 'sat-receiver', sourceType => 'satip',
    satipHost => '192.168.1.2', satipCap => 'DVBS2-4'};
my $state = {live => {pages => [{widgets => [$widget]}]}, draft => undef};
my @workers;
my $allowSet = 1;
$defs{cms} = {TYPE => 'FHEMCMS'};
$attr{cms}{diseqcSources} = 'auto';
$defs{WEB} = {CSRFTOKEN => 'secret'};
$FW_wname = 'WEB';
$FW_chash = {};

sub Log3 { }

sub request {
    my ($method, %args) = @_;
    @FW_httpheader = ("$method /fhemcms-sat-scan HTTP/1.1");
    %FW_webArgs = (cms => 'cms', widget => 'sat1', %args);
    my ($type, $body) = FHEMCMS_SatScanEndpoint('/fhemcms-sat-scan?XHR=1');
    is($type, 'application/json; charset=utf-8', 'returns JSON');
    return JSON::PP->new->utf8->decode($body);
}
sub finish_worker {
    my ($error, $channels) = @_;
    my $worker = JSON::PP->new->utf8->decode(decode_base64($workers[-1][1]));
    FHEMCMS_SatScanDone(encode_base64(JSON::PP->new->utf8->encode({
        cms => $worker->{cms}, token => $worker->{token}, error => $error,
        channels => $channels, transponders => defined($error) ? undef : []}), ''));
}

{
    no warnings qw(redefine once);
    local *main::FHEMCMS_CreateDataDir = sub { return (undef, $dir); };
    local *main::FHEMCMS_ReadVersion5State = sub { return ($state, undef); };
    local *main::Authorized = sub { return $_[1] eq 'cmd' && $_[2] eq 'set' ? $allowSet : 1; };
    local *main::BlockingCall = sub { push(@workers, [@_]); return {pid => 12345}; };

    my $response = request('POST', op => 'start', positions => '192');
    like($response->{error}, qr/CSRF/, 'requires CSRF token');
    $allowSet = 0;
    $response = request('POST', op => 'start', positions => '192', fwcsrf => 'secret');
    like($response->{error}, qr/Berechtigung/, 'requires set authorization');
    $allowSet = 1;
    $response = request('POST', op => 'start', positions => '192', fwcsrf => 'secret');
    is($response->{status}, 'running', 'starts scan for saved widget');
    my $job = $response->{job};
    is(scalar(@workers), 1, 'starts exactly one worker');
    my $channel = {name => 'Test', serviceId => 42, kind => 'tv', pmt => 100, vpid => 101, apid => 102};
    finish_worker(undef, [$channel]);
    $response = request('GET', op => 'status', job => $job);
    is_deeply([@{$response}{qw(status completed total tvCount)}], ['running', 1, 4, 1],
        'reports live scan progress');
    is_deeply([@{$response->{active}}{qw(position src freq pol)}], [192, 2, 11494, 'h'],
        'reports current target satellite, source and transponder');
    is($response->{warningCount}, 0, 'no failed transponders yet');
    finish_worker('Kein Signal', undef);
    finish_worker('Kein Signal', undef);
    finish_worker('Kein Signal', undef);
    $response = request('GET', op => 'status', job => $job);
    is($response->{status}, 'done', 'finishes scan');
    is($response->{warningCount}, 3, 'counts failed transponders separately from progress');
    ok(!exists($response->{active}), 'finished scan has no active transponder');
    my $ref = $response->{result}{scanRef};
    like($ref, qr/\A[0-9a-f]{64}\z/, 'returns immutable scan reference');
    my $file = "$dir/sat-channels-sat1-$ref.json";
    ok(-f $file, 'stores channel list separately from configuration');
    open(my $input, '<:raw', $file) or die $!;
    local $/;
    my $saved = JSON::PP->new->utf8->decode(<$input>);
    close($input);
    is($saved->{channels}[0]{name}, 'Test', 'persists scanned channel');
    is($saved->{source}{host}, '192.168.1.2', 'binds result to saved source');
    is($saved->{channels}[0]{satellite}, '19.2E', 'persisted sender has readable confirmed satellite');
    is($saved->{channels}[0]{src}, 1, 'persisted sender keeps DiSEqC source');
    ok(!exists($widget->{satipScan}), 'scan does not change published configuration');
    $response = request('GET', op => 'channels');
    like($response->{error}, qr/Keine Senderliste/, 'unpublished list is unavailable for playback');
    $widget->{satipScan} = $ref;
    $response = request('GET', op => 'channels');
    is_deeply($response->{channels}, [{id => '0', name => 'Test', kind => 'tv', src => 1, satellite => '19.2E'}],
        'published channel list exposes only safe selection fields');
    $response = request('GET', op => 'export');
    is($response->{channels}[0]{satellite}, '19.2E', 'download export includes satellite');
    like($response->{channels}[0]{stream_url}, qr/\?src=1&/, 'export stream URL retains correct source');
    is(FHEMCMS_Attr('set', 'cms', 'diseqcSources', 'auto'), undef, 'FHEM attribute accepts auto');
    like(FHEMCMS_Attr('set', 'cms', 'diseqcSources', '1,1'), qr/doppelte/, 'FHEM attribute rejects duplicates');
    $response = request('POST', op => 'remember', channel => '0', scanRef => $ref);
    like($response->{error}, qr/CSRF/, 'remembering a sender requires CSRF');
    $response = request('POST', op => 'remember', channel => '1', scanRef => $ref, fwcsrf => 'secret');
    like($response->{error}, qr/letzter|zuletzt/, 'rejects nonexistent sender');
    $response = request('POST', op => 'remember', channel => '0', scanRef => 'b' x 64, fwcsrf => 'secret');
    like($response->{error}, qr/letzter|zuletzt/, 'rejects stale channel list reference');
    $response = request('POST', op => 'remember', channel => '0', scanRef => $ref, fwcsrf => 'secret');
    is($response->{status}, 'done', 'persists last played sender centrally');
    $response = request('GET', op => 'channels');
    is($response->{lastChannel}, '0', 'new browser receives remembered sender');
    is_deeply($response->{channels}, [{id => '0', name => 'Test', kind => 'tv', src => 1, satellite => '19.2E'}],
        'remembering preserves published sender list');
    delete($widget->{satipScan});
    delete($FHEMCMS_SAT_SCAN_JOBS{cms});
    $state->{draft} = {pages => [{widgets => [{%{$widget}, satipScan => $ref}]}]};
    $response = request('GET', op => 'summary');
    is($response->{result}{tvCount}, 1, 'reads referenced scan after job expires');
    $response = request('GET', op => 'summary');
    is($response->{result}{scanRef}, $ref, 'summary reads the saved configuration reference');
    $state->{draft}{pages}[0]{widgets}[0]{satipHost} = '192.168.1.3';
    $response = request('GET', op => 'summary');
    like($response->{error}, qr/Senderliste/, 'rejects channel list for a different source');
    $state->{draft} = undef;
    $response = request('POST', op => 'start', positions => '192', fwcsrf => 'secret');
    $job = $response->{job};
    finish_worker('Verbindung fehlgeschlagen', undef);
    finish_worker('Verbindung fehlgeschlagen', undef);
    finish_worker('Verbindung fehlgeschlagen', undef);
    finish_worker('Verbindung fehlgeschlagen', undef);
    $response = request('GET', op => 'status', job => $job);
    like($response->{error}, qr/Verbindung fehlgeschlagen/, 'exposes receiver failure');
    ok(-f $file, 'failed rescan preserves previous result');
    $response = request('POST', op => 'start', positions => '192', fwcsrf => 'secret');
    $job = $response->{job};
    $response = request('POST', op => 'cancel', job => '0' x 64, fwcsrf => 'secret');
    like($response->{error}, qr/Kein passender/, 'rejects cancellation for a different scan');
    $response = request('POST', op => 'cancel', job => $job, fwcsrf => 'secret');
    is($response->{status}, 'cancelling', 'accepts cancellation for the active scan');
    finish_worker('SAT>IP-Suchlauf abgebrochen', undef);
    $response = request('GET', op => 'status', job => $job);
    is($response->{status}, 'cancelled', 'reports cancellation after worker exits');
    ok(-f $file, 'cancelled scan preserves previous result');
    $response = request('POST', op => 'start', positions => '192', fwcsrf => 'secret');
    $job = $response->{job};
    $state->{draft} = {pages => [{widgets => [{%{$widget}, satipHost => '192.168.1.3'}]}]};
    my $workerCount = scalar(@workers);
    finish_worker(undef, [$channel]);
    is(scalar(@workers), $workerCount, 'does not scan additional transponders after receiver change');
    $state->{draft} = undef;
    $response = request('GET', op => 'status', job => $job);
    like($response->{error}, qr/waehrend des Suchlaufs geaendert/,
        'refuses to save results when the configured receiver changed');
}
done_testing();
