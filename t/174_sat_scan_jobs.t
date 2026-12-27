use strict;
use warnings;
use Test::More;
use Digest::SHA qw(sha256_hex);
use JSON::PP ();
use MIME::Base64 qw(encode_base64 decode_base64);

our (%defs, %attr, %FHEMCMS_SAT_SCAN_JOBS);
$defs{cms} = {TYPE => 'FHEMCMS'};
my @workers;
sub FHEMCMS_ValidName { return defined($_[0]) && !ref($_[0]) && $_[0] =~ /\A[A-Za-z0-9_-]+\z/; }
sub FHEMCMS_NetworkProbePrivateIp { return defined($_[0]) && $_[0] eq '192.168.1.2'; }
sub BlockingCall { push(@workers, [@_]); return {pid => 12345}; }
sub Log3 { }
require './FHEM/lib/FHEMCMS/SatScanJobs.pm';

sub complete {
    my ($error, $channels, $transponders) = @_;
    my $request = JSON::PP->new->utf8->decode(decode_base64($workers[-1][1]));
    my $result = encode_base64(JSON::PP->new->utf8->encode({
        cms => $request->{cms}, token => $request->{token},
        error => $error, channels => $channels, transponders => $transponders}), '');
    FHEMCMS_SatScanDone($result);
}

is(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192], 0, 'auto'), undef, 'starts scan with a worker');
is(scalar(@workers), 1, 'schedules first transponder only');
is($FHEMCMS_SAT_SCAN_JOBS{cms}{status}, 'running', 'reports running state');
like(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192]), qr/bereits/, 'rejects overlapping scan');
complete(undef, [], []);
is(scalar(@workers), 2, 'schedules next transponder after successful worker');
is($FHEMCMS_SAT_SCAN_JOBS{cms}{scan}{successful}, 1, 'tracks successful transponder');
complete('Kein Signal', undef, undef);
complete(undef, [], []);
complete(undef, [], []);
is($FHEMCMS_SAT_SCAN_JOBS{cms}{status}, 'done', 'finishes after all sources');
is(scalar(@{$FHEMCMS_SAT_SCAN_JOBS{cms}{scan}{warnings}}), 1, 'preserves source failure');
is(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192], 0, 'auto'), undef, 'allows a rescan');
complete('Kein Signal', undef, undef);
complete('Kein Signal', undef, undef);
complete('Kein Signal', undef, undef);
complete('Kein Signal', undef, undef);
is($FHEMCMS_SAT_SCAN_JOBS{cms}{status}, 'error', 'does not report success when all sources fail');
like($FHEMCMS_SAT_SCAN_JOBS{cms}{error}, qr/Kein Transponder/, 'reports unsuccessful scan explicitly');
like(FHEMCMS_SatScanStart('cms', '../x', '192.168.1.2', [192]), qr/Widget-ID/, 'rejects unsafe widget ID');
like(FHEMCMS_SatScanStart('cms', 'sat-1', '8.8.8.8', [192]), qr/Adresse/, 'rejects non-private host');
{
    no warnings qw(redefine once);
    is(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192]), undef, 'starts scan to cancel');
    my $argument = $workers[-1][1];
    my $path = $FHEMCMS_SAT_SCAN_JOBS{cms}{cancelPath};
    is(FHEMCMS_SatScanCancel('cms'), undef, 'requests cooperative cancellation');
    is($FHEMCMS_SAT_SCAN_JOBS{cms}{status}, 'cancelling', 'waits for worker teardown');
    local *FHEMCMS::SatRtsp::scan_transponder = sub {
        my ($host, $transponder, $duration, $cancelled) = @_;
        return (undef, $cancelled->() ? 'SAT>IP-Suchlauf abgebrochen' : 'Abbruchsignal fehlt', undef);
    };
    my $encoded = FHEMCMS_SatScanWorker($argument);
    my $result = JSON::PP->new->utf8->decode(decode_base64($encoded));
    is($result->{error}, 'SAT>IP-Suchlauf abgebrochen', 'worker observes cancellation flag');
    FHEMCMS_SatScanDone($encoded);
    is($FHEMCMS_SAT_SCAN_JOBS{cms}{status}, 'cancelled', 'finishes cancellation after worker exits');
    ok(!-e $path, 'removes cancellation file after worker exits');
}
{
    no warnings qw(redefine once);
    my @http;
    local *main::FHEMCMS_SatHttpStart = sub {
        my ($host, $transponder, $callback, $includeData) = @_;
        my $request = {callback => $callback, includeData => $includeData};
        push(@http, $request);
        return ($request, undef);
    };
    local *main::FHEMCMS_SatHttpFinish = sub {
        my ($request, $error) = @_;
        $request->{callback}->(undef, $error, undef);
    };
    is(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192]), undef,
        'starts scan using HTTP');
    is(scalar(@http), 1, 'starts one HTTP transponder');
    ok(!$http[0]{includeData}, 'HTTP scan excludes data services by default');
    $http[0]{callback}->([], undef, []);
    is(scalar(@http), 2, 'starts next HTTP transponder after completion');
    is($FHEMCMS_SAT_SCAN_JOBS{cms}{scan}{successful}, 1, 'records HTTP result');
    my $cancelPath = $FHEMCMS_SAT_SCAN_JOBS{cms}{cancelPath};
    is(FHEMCMS_SatScanCancel('cms'), undef, 'cancels HTTP scan');
    is($FHEMCMS_SAT_SCAN_JOBS{cms}{status}, 'cancelled', 'HTTP cancellation completes');
    ok(!-e $cancelPath, 'HTTP cancellation removes temporary file');
    is(scalar(@http), 2, 'cancellation does not start another transponder');

    $attr{cms}{diseqcSources} = 'auto';
    is(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192, 282]), undef,
        'production job starts with default sources');
    my $workerCountBeforeNoTs = scalar(@workers);
    my $httpCountBeforeNoTs = scalar(@http);
    $http[-1]{callback}->(undef, 'Keine gueltigen TS-Pakete innerhalb von 2 Sekunden', undef);
    is(scalar(@workers), $workerCountBeforeNoTs, 'no TS probe never starts RTSP fallback');
    is(scalar(@http), $httpCountBeforeNoTs + 1, 'other reference probes remain queued');
    ok(!grep({ $_->{src} > 2 } @{$FHEMCMS_SAT_SCAN_JOBS{cms}{scan}{queue}}),
        'production default excludes sources three and four');
    is(FHEMCMS_SatScanCancel('cms'), undef, 'default-source job cancels cleanly');
    delete($attr{cms}{diseqcSources});

    is(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192]), undef,
        'starts HTTP scan for fallback');
    my $workerCount = scalar(@workers);
    $http[-1]{callback}->(undef, 'HTTP nicht verfuegbar', undef);
    is(scalar(@workers), $workerCount + 1, 'HTTP failure starts RTSP fallback');
    is(FHEMCMS_SatScanCancel('cms'), undef, 'fallback worker can be cancelled');
    complete('SAT>IP-Suchlauf abgebrochen', undef, undef);
    is($FHEMCMS_SAT_SCAN_JOBS{cms}{status}, 'cancelled', 'fallback cancellation completes');
    is(FHEMCMS_SatScanStart('cms', 'sat-1', '192.168.1.2', [192], 0, '1,2', JSON::PP::true), undef,
        'starts scan with explicit data-service option');
    ok($http[-1]{includeData}, 'widget option reaches nonblocking HTTP parser');
    $http[-1]{callback}->(undef, 'HTTP nicht verfuegbar', undef);
    my $workerRequest = JSON::PP->new->utf8->decode(decode_base64($workers[-1][1]));
    ok($workerRequest->{includeData}, 'widget option also reaches RTSP fallback worker');
    is(FHEMCMS_SatScanCancel('cms'), undef, 'data-service job cancels');
    complete('SAT>IP-Suchlauf abgebrochen', undef, undef);
}
done_testing();
