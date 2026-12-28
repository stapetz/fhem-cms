use strict;
use warnings;
use Test::More;
use File::Temp qw(tempdir);
use JSON::PP ();
use MIME::Base64 qw(encode_base64 decode_base64);

require './FHEM/01_FHEMCMS.pm';
our (%defs, %attr, %FW_webArgs, @FW_httpheader, $FW_chash, $FW_wname, %FHEMCMS_SAT_SCAN_JOBS);
my $root = tempdir(CLEANUP => 1);
my $dir = "$root/cms";
mkdir($dir) or die $!;
my $widget = {id => 'sat1', type => 'sat-receiver', sourceType => 'satip',
    satipHost => '192.168.1.2', satipCap => 'DVBS2-4', satipSources => 'auto',
    satipIncludeData => JSON::PP::true};
my $state = {live => {pages => [{widgets => [$widget]}]}, draft => undef};
my @workers;
my $allowSet = 1;
$defs{cms} = {TYPE => 'FHEMCMS'};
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

for my $schema (5, 6, 7) {
    my $validated = {%{$widget}, satipName => 'Test receiver', satipSources => '1,3',
        satipSatellites => [192, 282], grid => {col => 1, row => 2, w => 8, h => 7}};
    my $config = {schemaVersion => $schema, settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'start', title => 'Start', widgets => [$validated]}]};
    is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema persists widget sources and satellites");
    $validated->{satipSources} = '1,1';
    like(FHEMCMS_ValidateConfig($config, $schema), qr/doppelte/, "schema $schema rejects duplicate source");
    $validated->{satipSources} = 'auto';
    $validated->{satipSatellites} = [192, 192];
    like(FHEMCMS_ValidateConfig($config, $schema), qr/Doppelte/, "schema $schema rejects duplicate satellite");
    delete($validated->{satipSources});
    delete($validated->{satipSatellites});
    is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema keeps legacy widgets valid");
}
ok(!FHEMCMS_ValidName('@sat-receivers'), 'shared catalog cannot be mistaken for a CMS cleanup target');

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
    my $channel = {name => 'Test', serviceId => 42, kind => 'tv', type => 'tv',
        quality => 'hd', encrypted => JSON::PP::false, pmt => 100, vpid => 101, apid => 102};
    finish_worker(undef, [$channel]);
    $response = request('GET', op => 'status', job => $job);
    is_deeply([@{$response}{qw(status completed total tvCount)}], ['running', 1, 4, 1],
        'reports live scan progress');
    is_deeply([@{$response->{active}}{qw(position src freq pol)}], [192, 2, 11494, 'h'],
        'reports current target satellite, source and transponder');
    is($response->{warningCount}, 0, 'no failed transponders yet');
    is($response->{failedCount}, 0, 'reports no failed transponders');
    $FHEMCMS_SAT_SCAN_JOBS{cms}{scan}{warnings} = [map { {error => "warning $_"} } 1 .. 7];
    $response = request('GET', op => 'status', job => $job);
    is_deeply($response->{warnings}, [map { "warning $_" } 3 .. 7], 'returns the latest five warnings');
    $FHEMCMS_SAT_SCAN_JOBS{cms}{scan}{warnings} = [];
    finish_worker('Kein Signal', undef);
    finish_worker('Kein Signal', undef);
    finish_worker('Kein Signal', undef);
    $response = request('GET', op => 'status', job => $job);
    is($response->{status}, 'done', 'finishes scan');
    is($response->{warningCount}, 3, 'counts failed transponders separately from progress');
    is($response->{failedCount}, 3, 'reports failed transponders independently of notices');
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
    is_deeply($response->{channels}, [{id => '0', name => 'Test', kind => 'tv', type => 'tv',
        quality => 'hd', encrypted => JSON::PP::false, src => 1, satellite => '19.2E'}],
        'published channel list exposes only safe selection fields');
    $response = request('GET', op => 'export');
    is($response->{channels}[0]{satellite}, '19.2E', 'download export includes satellite');
    like($response->{channels}[0]{stream_url}, qr/\?src=1&/, 'export stream URL retains correct source');
    is($response->{channels}[0]{service_id}, 42, 'export has requested service_id alias');
    is($response->{channels}[0]{quality}, 'hd', 'export retains SDT quality');
    ok(JSON::PP::is_bool($response->{channels}[0]{encrypted}) && !$response->{channels}[0]{encrypted},
        'export keeps real JSON false, not numeric zero');
    like($response->{channels}[0]{stream_url}, qr/pids=0,17,100,101,102\z/, 'export URL has requested PMT/video/audio PIDs without EPG');
    {
        my $data = {%{$saved->{channels}[0]}, kind => 'data', type => 'data', encrypted => JSON::PP::false};
        delete(@{$data}{qw(apid vpid quality)});
        my $radio = {%{$saved->{channels}[0]}, kind => 'radio', type => 'radio', quality => 'audio'};
        delete($radio->{vpid});
        my $pay = {%{$saved->{channels}[0]}, encrypted => JSON::PP::true, quality => 'uhd'};
        local *main::FHEMCMS_SatLiveChannels = sub { return ($widget, [$pay, $radio, $data], undef, $dir); };
        $response = request('GET', op => 'export');
        is_deeply([map { $_->{type} } @{$response->{channels}}], ['tv', 'radio', 'data'],
            'JSON export retains all selected service categories');
        ok($response->{channels}[0]{encrypted} && $response->{channels}[0]{quality} eq 'uhd',
            'Pay-TV/UHD classification retained in downloadable JSON');
        is($response->{channels}[1]{quality}, 'audio', 'radio export has audio quality');
        like($response->{channels}[2]{stream_url}, qr/pids=0,17,100\z/, 'data export has no invented media PIDs');
        ok(!exists($response->{channels}[2]{quality}), 'data export omits inapplicable quality');
    }
    $response = request('GET', op => 'profiles');
    is($response->{items}[0]{sources}, 'auto', 'shared profile retains widget source selection');
    ok($response->{items}[0]{includeData}, 'shared receiver profile retains data-service scan option');
    is($response->{items}[0]{scanRef}, $ref, 'scan offers its immutable version to other widgets');
    like(FHEMCMS_SatCatalogSave($dir, $widget->{satipHost}, $ref, {%{$saved}, sources => '1'}),
        qr/anderen Daten/, 'existing shared revision cannot be overwritten');
    {
        my ($catalogDir, $catalogError) = FHEMCMS_SatCatalogDir($dir, 0);
        is($catalogError, undef, 'shared directory resolves independently of CMS name');
        my $linkRef = 'e' x 64;
        symlink($file, "$catalogDir/" . Digest::SHA::sha256_hex($widget->{satipHost}) . "-$linkRef.json") or die $!;
        my (undef, $linkError) = FHEMCMS_SatCatalogRead($dir, $widget->{satipHost}, $linkRef);
        like($linkError, qr/Symlink/, 'profile reader never follows symlink');
        unlink("$catalogDir/" . Digest::SHA::sha256_hex($widget->{satipHost}) . "-$linkRef.json") or die $!;
    }
    $response = request('POST', op => 'adopt', scanRef => $ref);
    like($response->{error}, qr/CSRF/, 'profile adoption needs CSRF');
    $response = request('POST', op => 'adopt', scanRef => '../bad', fwcsrf => 'secret');
    like($response->{error}, qr/Profilkennung/, 'profile identity rejects path traversal');
    {
        local $widget->{id} = 'sat2';
        $response = request('POST', widget => 'sat2', op => 'adopt', scanRef => $ref, fwcsrf => 'secret');
        is($response->{result}{sources}, 'auto', 'other widget explicitly adopts source settings with list');
        ok(-f "$dir/sat-channels-sat2-$ref.json", 'adoption creates an immutable local senderlist');
        is($widget->{satipScan}, $ref, 'endpoint never edits widget configuration');
    }
    {
        my $otherDir = "$root/other";
        mkdir($otherDir) or die $!;
        $defs{other} = {TYPE => 'FHEMCMS'};
        local *main::FHEMCMS_CreateDataDir = sub { return (undef, $otherDir); };
        $response = request('GET', cms => 'other', op => 'profiles');
        is($response->{items}[0]{scanRef}, $ref, 'another CMS sees receiver profiles on the same server');
        $response = request('POST', cms => 'other', op => 'adopt', scanRef => $ref, fwcsrf => 'secret');
        is($response->{status}, 'done', 'another CMS explicitly adopts shared profile');
        ok(-f "$otherDir/sat-channels-sat1-$ref.json", 'another CMS owns its playback snapshot');
        local $widget->{satipHost} = '192.168.1.3';
        $response = request('POST', cms => 'other', op => 'adopt', scanRef => $ref, fwcsrf => 'secret');
        ok($response->{error}, 'profile is bound to actual receiver, not just its version');
    }
    $response = request('POST', op => 'settings', fwcsrf => 'secret');
    is($response->{status}, 'done', 'settings can be shared independently of channel list');
    $response = request('GET', op => 'profiles');
    my ($settings) = grep { $_->{settingsOnly} } @{$response->{items}};
    ok($settings, 'catalog explicitly labels settings-only profile');
    $response = request('POST', op => 'adopt', scanRef => $settings->{scanRef}, fwcsrf => 'secret');
    is($response->{result}{settingsOnly}, 1, 'settings-only adoption keeps existing senderlist');
    ok($response->{result}{includeData}, 'settings-only adoption also transfers data-service option');
    ok(!-e "$dir/sat-channels-sat1-$settings->{scanRef}.json", 'settings adoption creates no empty senderlist');
    $response = request('POST', op => 'share', fwcsrf => 'secret');
    is($response->{status}, 'done', 'existing senderlist can be explicitly shared again');
    my $originalRef = $widget->{satipScan};
    my $legacyPath = "$dir/sat-channels-sat1-" . ('f' x 64) . '.json';
    my %legacy = %{$saved};
    delete($legacy{sources});
    is(FHEMCMS_WizardAtomicWrite($legacyPath, JSON::PP->new->utf8->canonical->encode(\%legacy)), undef,
        'legacy-list fixture saved without source settings');
    $widget->{satipScan} = 'f' x 64;
    $response = request('POST', op => 'share', fwcsrf => 'secret');
    is($response->{status}, 'done', 'legacy list shared without changing its bytes');
    isnt($response->{result}{scanRef}, $widget->{satipScan}, 'legacy metadata receives separate immutable shared identity');
    $widget->{satipScan} = $originalRef;
    $allowSet = 0;
    $response = request('POST', op => 'adopt', scanRef => $ref, fwcsrf => 'secret');
    like($response->{error}, qr/Berechtigung/, 'shared profile adoption requires set authorization');
    $allowSet = 1;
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
    is_deeply($response->{channels}, [{id => '0', name => 'Test', kind => 'tv', type => 'tv',
        quality => 'hd', encrypted => JSON::PP::false, src => 1, satellite => '19.2E'}],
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
