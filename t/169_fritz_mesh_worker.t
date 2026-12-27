use strict;
use warnings;
use Test::More;
use JSON::PP ();
use Socket qw(AF_UNIX SOCK_STREAM PF_UNSPEC);
use Time::HiRes qw(time);

our (%defs, %attr, %data, %selectlist, $FW_chash, $readingFnAttributes);
our (%FHEMCMS_FRITZ_MESH_JOBS, %FHEMCMS_FRITZ_MESH_LIMIT);
our ($mock_result, $mock_mode, $authorized, $deny_device, $fail_start);
my @children;
my @logs;
my @authorization;
my $socket_registered;
my $json = JSON::PP->new->utf8;
sub Log { die 'sensitive log' if join(' ', @_) =~ /secret/; push @logs, join(' ', @_); }
sub Log3 { die 'sensitive log' if join(' ', @_) =~ /secret/; push @logs, join(' ', @_); }
sub Authorized {
    push @authorization, [@_];
    return $authorized && !($_[0]{deny} // 0) && (!defined($deny_device) || $_[2] ne $deny_device);
}
sub InternalTimer { return; }
sub RemoveInternalTimer { return; }
sub BlockingKill { my ($worker) = @_; kill 9, $worker->{pid} if $worker->{pid}; }
sub BlockingCall {
    my ($fn, $arg, $done, $timeout, $abort) = @_;
    my ($source) = split(/\|/, $arg);
    my $job = $FHEMCMS_FRITZ_MESH_JOBS{$source};
    $socket_registered = $job && $job->{watch}
        && $selectlist{$job->{watch}} && $selectlist{$job->{watch}} == $job->{watch}
        && $job->{watch}{FD} == fileno($job->{reader});
    return undef if $fail_start;
    socketpair(my $reader, my $writer, AF_UNIX, SOCK_STREAM, PF_UNSPEC) or die $!;
    my $pid = fork();
    die $! if (!defined $pid);
    if (!$pid) {
        close $reader;
        no strict 'refs';
        my $result = &{$fn}($arg);
        syswrite($writer, $result);
        close $writer;
        exit 0;
    }
    close $writer;
    push @children, {pid => $pid, reader => $reader, done => $done};
    return {pid => $pid};
}

{
    package Fritz;
    sub Fritz_Log { die "sensitive log was not suppressed"; }
    sub Fritz_call_javaScript {
        my ($source, $path) = @_;
        Fritz_Log($source, 3, 'SID secret');
        main::Log(3, 'SID secret');
        main::Log3($source, 4, 'raw secret');
        if ($main::mock_mode eq 'die') {
            warn 'secret warning';
            die 'secret exception';
        }
        return {Error => 'secret credentials'} if ($main::mock_mode eq 'error');
        $main::mock_result->{data}{landevice}[0]{name} = $path if $main::mock_mode eq 'path';
        return $main::mock_result;
    }
}

require './FHEM/01_FHEMCMS.pm';

sub answer {
    return $json->decode(FHEMCMS_Get($defs{CMS}, 'CMS', 'fritzmeshsnapshot', @_));
}
sub wait_workers {
    my $deadline = time() + 8;
    while (@children && time() < $deadline) {
        my $mask = '';
        vec($mask, fileno($_->{reader}), 1) = 1 for @children;
        vec($mask, $_->{FD}, 1) = 1 for values %selectlist;
        my $ready = $mask;
        select($ready, undef, undef, 0.1);
        for my $watch (values %selectlist) {
            $watch->{directReadFn}->($watch) if vec($ready, $watch->{FD}, 1);
        }
        for my $child (@children) {
            next if !vec($ready, fileno($child->{reader}), 1);
            my $n = sysread($child->{reader}, my $reply, 1024);
            if ($n) {
                no strict 'refs';
                &{$child->{done}}($reply);
            }
            close $child->{reader};
            waitpid($child->{pid}, 0);
            $child->{finished} = 1;
        }
        @children = grep { !$_->{finished} } @children;
    }
    ok(!@children, 'worker exits within the test deadline');
    for (1..100) {
        my @watches = values %selectlist;
        last if !@watches;
        my $mask = '';
        vec($mask, $_->{FD}, 1) = 1 for @watches;
        last if !select($mask, undef, undef, 0.01);
        $_->{directReadFn}->($_) for grep { vec($mask, $_->{FD}, 1) } @watches;
    }
}

$authorized = 1;
$FW_chash = {NAME => 'web'};
$defs{CMS} = {NAME => 'CMS', TYPE => 'FHEMCMS'};
$defs{Box} = {NAME => 'Box', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 851, sid => 'secret'}};
$mock_mode = '';
$mock_result = {sid => 'secret', data => {landevice => [
    {UID => 'landevice1', name => 'Router', friendly_name => 'Box', vendorname => 'AVM',
        mesh_UIDs => '1', online => '1', active => '1', password => 'secret',
        link_list => [{entry => [{is_uplink => '0', is_connected => '1',
            remote_dev_mesh_uid => '2', media_type => 'ethernet', extra => 'secret'},
            {is_uplink => '1', is_connected => '1', remote_dev_mesh_uid => '308',
                media_type => 'ethernet'}]}]},
    {UID => 'landevice2', name => 'Offline', mesh_UIDs => '308', online => '0', active => '0'},
]}};

$authorized = 0;
is(answer('Box')->{error}, 'forbidden', 'denies access before starting a worker');
is(scalar @children, 0, 'denied request starts no worker');
$authorized = 1;
$defs{CMS}{CL} = $FW_chash;
@authorization = ();
$deny_device = 'Box';
is(answer('Box')->{error}, 'forbidden', 'denies a source excluded by FHEMWEB');
is_deeply([map { [$_->[1], $_->[2]] } @authorization],
    [['cmd', 'get'], ['devicename', 'CMS'], ['devicename', 'Box']],
    'FHEMWEB get checks command, CMS and source against the active client');
ok(!grep({ $_->[0] != $FW_chash } @authorization), 'all authorization checks use the FHEMWEB client');
undef $deny_device;
$deny_device = 'CMS';
is(answer('Box')->{error}, 'forbidden', 'denies an excluded CMS device');
undef $deny_device;
is(answer('Box')->{status}, 'pending', 'first request starts asynchronous worker');
ok($socket_registered, 'snapshot socket is registered before BlockingCall forks');
is(answer('Box')->{status}, 'pending', 'poll does not start another worker');
is(scalar @children, 1, 'one worker per source');
wait_workers();
my $done = answer('Box');
is($done->{status}, 'done', 'completed snapshot returned');
is($done->{devices}[0]{link_list}[0]{entry}[0]{remote_dev_mesh_uid}, '2', 'preserves mesh link');
is($done->{devices}[0]{link_list}[0]{entry}[1]{remote_dev_mesh_uid}, '308', 'preserves later uplinks after a child link');
is($done->{devices}[0]{link_list}[0]{entry}[1]{is_uplink}, '1', 'preserves the original uplink flag');
ok(!exists($done->{devices}[1]{link_list}), 'devices without link lists remain present');
like(FHEMCMS_FritzMeshJson($done), qr/"mesh_UIDs":"308"/, 'mesh UID remains a JSON string');
like(FHEMCMS_FritzMeshJson($done), qr/"is_connected":"1"/, 'link flags remain JSON strings');
unlike($json->encode($done), qr/secret|password|extra/, 'omits SID and unrequested fields');
unlike(join(' ', @logs), qr/secret|raw/, 'worker does not log secrets or raw data');
is(answer('Box', 'refresh')->{status}, 'done', 'successful snapshots are rate limited');
$deny_device = 'Box';
is(answer('Box')->{error}, 'forbidden', 'cached snapshot remains access controlled');
undef $deny_device;
$defs{CMS}{CL} = {deny => 1};
is(answer('Box')->{error}, 'forbidden', 'get client restrictions are checked even outside FHEMWEB');
delete $defs{CMS}{CL};
{
    local $defs{CMS}{CL} = undef;
    local $FW_chash = {deny => 1};
    is(answer('Box')->{status}, 'done', 'local get does not reuse a stale FHEMWEB client');
}

$defs{NoLua} = {NAME => 'NoLua', TYPE => 'FritzSmart', fhem => {fwVersion => 851}};
is(answer('NoLua')->{error}, 'unsupported_version', 'unknown LUADATA is not treated as available');
$defs{NoLua}{LUADATA} = -1;
is(answer('NoLua')->{error}, 'unsupported_version', 'initial LUADATA state is not treated as available');
$defs{NoLua}{LUADATA} = 0;
is(answer('NoLua')->{error}, 'unsupported_version', 'disabled LUADATA is not treated as available');

$defs{StartFail} = {NAME => 'StartFail', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 851}};
{
    local $fail_start = 1;
    is(answer('StartFail')->{error}, 'start_failed', 'reports a BlockingCall start failure');
    ok($socket_registered, 'socket was registered even when worker startup failed');
    ok(!keys(%selectlist), 'failed startup removes the registered socket');
}

$defs{Old} = {NAME => 'Old', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 809}};
$mock_mode = 'path';
is(answer('Old')->{status}, 'pending', 'separate source starts independently');
wait_workers();
is(answer('Old')->{devices}[0]{name}, 'generic?ui=landevice', 'selects pre-8.10 API');

$defs{New} = {NAME => 'New', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 810}};
is(answer('New')->{status}, 'pending', '8.10 source starts');
wait_workers();
is(answer('New')->{devices}[0]{name}, 'generic/landevice', 'selects 8.10 API');
is(answer('Box')->{devices}[0]{name}, 'Router', 'separate source snapshots do not overwrite each other');
$defs{New}{DEF} = 'changed-host';
is(answer('New')->{error}, 'rate_limited', 'source modified in place cannot reuse an old snapshot');

$defs{Bad} = {NAME => 'Bad', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 851}};
$mock_mode = 'error';
is(answer('Bad')->{status}, 'pending', 'failed request runs in worker');
wait_workers();
my $bad = answer('Bad');
is($bad->{status}, 'error', 'worker failure returned as error');
is($bad->{error}, 'authentication_failed', 'login failure is classified without exposing details');
unlike($json->encode($bad), qr/secret/, 'failure does not expose credentials');
is(answer('Bad', 'refresh')->{status}, 'error', 'failure cooldown prevents repeated logins');
is(scalar @children, 0, 'cooldown starts no worker');

my $source = {data => {landevice => [{name => 'x' x 513}]}};
my (undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'invalid_data', 'rejects oversized fields');
$source->{data}{landevice} = [map { {} } 1..2048];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, undef, 'accepts exactly 2048 devices');
$source->{data}{landevice} = [map { {} } 1..2049];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'limit_exceeded', 'rejects too many devices');
$source->{data}{landevice} = [{link_list => [{entry => [map { {} } 1..129]}]}];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'invalid_data', 'rejects too many links');
$source->{data}{landevice} = [{UID => 'landevice1', ip => '192.168.1.1', link_list => ''},
    {UID => 'landevice2', link_list => []}];
my ($empty_links, $empty_links_error) = FHEMCMS_FritzMeshFilter($source);
is($empty_links_error, undef, 'accepts empty string and empty array as absent link lists');
my $empty_links_devices = $json->decode($empty_links)->{devices};
ok(!exists($empty_links_devices->[0]{link_list}), 'omits an empty string link list');
is($empty_links_devices->[0]{ip}, '192.168.1.1', 'preserves the reported address for source identification');
is_deeply($empty_links_devices->[1]{link_list}, [], 'retains an empty array link list');
$source->{data}{landevice} = [{link_list => 'invalid'}];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'invalid_data', 'rejects nonempty string link lists');
$source->{data}{landevice} = [{mesh_UIDs => ['308']}];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'invalid_data', 'rejects array mesh UIDs');
$source->{data}{landevice} = [{mesh_UIDs => 308}];
my ($numeric_mesh) = FHEMCMS_FritzMeshFilter($source);
like($numeric_mesh, qr/"mesh_UIDs":"308"/, 'serializes a scalar mesh UID as a string');
$source->{data}{landevice} = [{link_list => [map { {entry => []} } 1..65]}];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'invalid_data', 'rejects more than 64 link lists per device');
$source->{data}{landevice} = [{link_list => [
    map { {entry => [map { {} } 1..128]} } 1..64
]}];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, undef, 'accepts 64 lists of 128 links and exactly 8192 total');
push @{$source->{data}{landevice}}, {link_list => [{entry => [{}]}]};
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'limit_exceeded', 'rejects more than 8192 links across devices');
$source->{data}{landevice} = [map { {link_list => [map { {entry => []} } 1..64]} } 1..65];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, undef, 'does not impose a separate global list limit');
$source->{data}{landevice} = [map { {name => 'x' x 500} } 1..1023];
push @{$source->{data}{landevice}}, {name => 'x' x 471};
my ($boundary, $boundary_error) = FHEMCMS_FritzMeshFilter($source);
is($boundary_error, undef, 'accepts a snapshot at the byte limit');
is(length($boundary // ''), 524288, 'boundary snapshot is exactly 512 KiB');
$source->{data}{landevice}[-1]{name} .= 'x';
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'limit_exceeded', 'rejects a snapshot one byte over the limit');

$defs{Time} = {NAME => 'Time', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 851}};
$mock_mode = '';
is(answer('Time')->{status}, 'pending', 'timeout test starts worker');
my $old = $FHEMCMS_FRITZ_MESH_JOBS{Time};
my $old_id = "Time|$old->{token}";
FHEMCMS_FritzMeshAbort($old_id);
is(answer('Time')->{error}, 'timeout', 'timeout produces a distinct error');
wait_workers();
is(answer('Time')->{error}, 'timeout', 'old completion cannot replace timeout');

$FHEMCMS_FRITZ_MESH_LIMIT{Time} = 0;
$old->{until} = 0;
is(answer('Time')->{status}, 'pending', 'a new generation can start after cooldown');
FHEMCMS_FritzMeshDone("$old_id|ok");
FHEMCMS_FritzMeshAbort($old_id);
is(answer('Time')->{status}, 'pending', 'old callback cannot complete new worker');
wait_workers();
is(answer('Time')->{status}, 'done', 'new generation completes');

$defs{Exception} = {NAME => 'Exception', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 851}};
$mock_mode = 'die';
is(answer('Exception')->{status}, 'pending', 'exception test starts');
wait_workers();
is(answer('Exception')->{error}, 'request_failed', 'exception is safely classified');
unlike(join(' ', @logs), qr/secret/, 'exception details never reach the parent log');

$defs{Large} = {NAME => 'Large', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 851}};
$mock_mode = '';
$mock_result = {data => {landevice => [map { {UID => "landevice$_", name => 'x' x 400} } 1..400]}};
is(answer('Large')->{status}, 'pending', 'large bounded snapshot starts');
wait_workers();
is(scalar @{answer('Large')->{devices}}, 400, 'large snapshot crosses the socket in multiple writes');
$source->{data}{landevice} = [map { {name => 'x' x 500} } 1..1100];
(undef, $error) = FHEMCMS_FritzMeshFilter($source);
is($error, 'limit_exceeded', 'rejects output exceeding the byte limit');

$defs{Replace} = {NAME => 'Replace', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 851}};
$mock_result = {data => {landevice => [{name => 'old'}]}};
is(answer('Replace')->{status}, 'pending', 'old source starts');
my $replaced_id = 'Replace|' . $FHEMCMS_FRITZ_MESH_JOBS{Replace}{token};
$defs{Replace} = {NAME => 'Replace', TYPE => 'FritzSmart', LUADATA => 1, fhem => {fwVersion => 810}};
FHEMCMS_FritzMeshDone("$replaced_id|ok");
is(answer('Replace')->{error}, 'rate_limited', 'redefined source cannot reuse an old snapshot or bypass cooldown');
wait_workers();
is(answer('Replace')->{error}, 'rate_limited', 'old source worker remains rejected');

done_testing();
