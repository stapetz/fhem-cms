package main;

use strict;
use warnings;
use Socket qw(AF_UNIX SOCK_STREAM PF_UNSPEC);
use Scalar::Util qw(refaddr blessed);
use Digest::SHA qw(sha256_hex);
use JSON::PP ();
use Time::HiRes ();
use Errno qw(EINTR);

our (%defs, %selectlist, $FW_chash);
our (%FHEMCMS_FRITZ_MESH_JOBS, %FHEMCMS_FRITZ_MESH_LIMIT);
our $FHEMCMS_FRITZ_MESH_SEQ;
$FHEMCMS_FRITZ_MESH_SEQ //= 0;

my $MAX_BYTES = 524288;
my $MAX_DEVICES = 2048;
my $TIMEOUT = 45;
my $FAIL_DELAY = 300;
my $SUCCESS_DELAY = 60;

sub FHEMCMS_FritzMeshJson {
    return JSON::PP->new->utf8->canonical->encode($_[0]);
}

sub FHEMCMS_FritzMeshError {
    return FHEMCMS_FritzMeshJson({status => 'error', error => $_[0]});
}

sub FHEMCMS_FritzMeshSameSource {
    my ($job, $source) = @_;
    return ref($source) eq 'HASH' && ($source->{TYPE} // '') eq 'FritzSmart'
        && refaddr($job->{source}) == refaddr($source)
        && ref($source->{fhem}) eq 'HASH'
        && ($source->{DEF} // '') eq $job->{source_def}
        && ($source->{HOST} // '') eq $job->{source_host}
        && ($source->{fhem}{fwVersion} // '') eq $job->{source_version};
}

sub FHEMCMS_FritzMeshGet {
    my ($cms, @args) = @_;
    return FHEMCMS_FritzMeshError('invalid_arguments')
        if (@args < 1 || @args > 2 || !FHEMCMS_ValidName($args[0])
            || (@args == 2 && $args[1] ne 'refresh'));
    my $name = $args[0];
    return FHEMCMS_FritzMeshError('invalid_arguments')
        if (ref($cms) ne 'HASH' || !FHEMCMS_ValidName($cms->{NAME}));
    my $client = exists($cms->{CL}) ? $cms->{CL} : $FW_chash;
    return FHEMCMS_FritzMeshError('forbidden')
        if (defined($client) && (!defined(&Authorized)
            || !Authorized($client, 'cmd', 'get')
            || !Authorized($client, 'devicename', $cms->{NAME})
            || !Authorized($client, 'devicename', $name)));
    my $source = $defs{$name};
    return FHEMCMS_FritzMeshError('invalid_source')
        if (ref($source) ne 'HASH' || ($source->{TYPE} // '') ne 'FritzSmart');
    my $version = ref($source->{fhem}) eq 'HASH' ? $source->{fhem}{fwVersion} : undef;
    return FHEMCMS_FritzMeshError('unsupported_version')
        if (!defined($version) || ref($version) || $version !~ /\A\d+\z/ || $version < 800
            || ($source->{LUADATA} // '') ne '1' || !defined(&Fritz::Fritz_call_javaScript));

    my $now = Time::HiRes::time();
    for my $key (keys %FHEMCMS_FRITZ_MESH_JOBS) {
        my $old = $FHEMCMS_FRITZ_MESH_JOBS{$key};
        next if ($old->{status} eq 'pending' || $now < ($old->{until} // 0));
        FHEMCMS_FritzMeshClose($old);
        delete $FHEMCMS_FRITZ_MESH_JOBS{$key};
    }
    delete $FHEMCMS_FRITZ_MESH_LIMIT{$_}
        for grep { $now >= $FHEMCMS_FRITZ_MESH_LIMIT{$_} } keys %FHEMCMS_FRITZ_MESH_LIMIT;
    my $job = $FHEMCMS_FRITZ_MESH_JOBS{$name};
    if ($job && !FHEMCMS_FritzMeshSameSource($job, $source)) {
        FHEMCMS_FritzMeshClose($job);
        delete $FHEMCMS_FRITZ_MESH_JOBS{$name};
        $job = undef;
    }
    return FHEMCMS_FritzMeshJson({status => 'pending'}) if ($job && $job->{status} eq 'pending');
    if ($job && ($args[1] // '') ne 'refresh' && $now < ($job->{until} // 0)) {
        return $job->{response};
    }
    if ($now < ($FHEMCMS_FRITZ_MESH_LIMIT{$name} // 0)) {
        return $job->{response} if ($job && $job->{response});
        return FHEMCMS_FritzMeshError('rate_limited');
    }
    return FHEMCMS_FritzMeshError('unavailable')
        if ($^O =~ /\A(?:MSWin32|cygwin)\z/i || !defined(&BlockingCall) || !defined(&BlockingKill) || !defined(&InternalTimer)
            || keys(%FHEMCMS_FRITZ_MESH_LIMIT) >= 256
            || scalar(grep { $_->{status} eq 'pending' } values %FHEMCMS_FRITZ_MESH_JOBS) >= 16);
    my ($reader, $writer);
    return FHEMCMS_FritzMeshError('unavailable')
        if (!socketpair($reader, $writer, AF_UNIX, SOCK_STREAM, PF_UNSPEC));
    binmode($reader);
    binmode($writer);
    my $token = sha256_hex(join("\0", $$, ++$FHEMCMS_FRITZ_MESH_SEQ, $now, refaddr($source)));
    $job = {name => $name, token => $token, source => $source, status => 'pending',
        source_def => $source->{DEF} // '', source_host => $source->{HOST} // '',
        source_version => $version,
        reader => $reader, writer => $writer, buffer => ''};
    $FHEMCMS_FRITZ_MESH_JOBS{$name} = $job;
    $FHEMCMS_FRITZ_MESH_LIMIT{$name} = $now + $FAIL_DELAY;
    my $watch = {FD => fileno($reader), directReadFn => \&FHEMCMS_FritzMeshRead, job => $job};
    $job->{watch} = $watch;
    $selectlist{$watch} = $watch;
    my $id = "$name|$token";
    my $worker = eval { BlockingCall('FHEMCMS_FritzMeshWorker', $id, 'FHEMCMS_FritzMeshDone',
        $TIMEOUT, 'FHEMCMS_FritzMeshAbort', $id) };
    if (!$worker || ref($worker) ne 'HASH' || ($worker->{pid} // '') !~ /\A\d+\z/) {
        $worker->{fn} = undef if (ref($worker) eq 'HASH' && ($worker->{pid} // '') =~ /:/);
        FHEMCMS_FritzMeshFail($job, 'start_failed');
        return $job->{response};
    }
    $job->{worker} = $worker;
    close(delete $job->{writer});
    InternalTimer($now + $TIMEOUT + 5, 'FHEMCMS_FritzMeshExpire', $job, 0);
    return FHEMCMS_FritzMeshJson({status => 'pending'});
}

sub FHEMCMS_FritzMeshCurrent {
    my ($id) = @_;
    return undef if (!defined($id) || $id !~ /\A([A-Za-z0-9_.-]{1,128})\|([0-9a-f]{64})\z/);
    my ($name, $token) = ($1, $2);
    my $job = $FHEMCMS_FRITZ_MESH_JOBS{$name};
    return undef if (!$job || $job->{token} ne $token || $job->{status} ne 'pending');
    if (!FHEMCMS_FritzMeshSameSource($job, $defs{$name})) {
        FHEMCMS_FritzMeshClose($job);
        delete $FHEMCMS_FRITZ_MESH_JOBS{$name};
        return undef;
    }
    return $job;
}

sub FHEMCMS_FritzMeshClose {
    my ($job) = @_;
    delete $selectlist{$job->{watch}} if ($job->{watch});
    close(delete $job->{reader}) if ($job->{reader});
    close(delete $job->{writer}) if ($job->{writer});
    delete $job->{watch};
    delete $job->{buffer};
    RemoveInternalTimer($job, 'FHEMCMS_FritzMeshExpire') if (defined(&RemoveInternalTimer));
}

sub FHEMCMS_FritzMeshFail {
    my ($job, $code) = @_;
    FHEMCMS_FritzMeshClose($job);
    $job->{status} = 'error';
    $job->{response} = FHEMCMS_FritzMeshError($code);
    $job->{until} = Time::HiRes::time() + $FAIL_DELAY;
    $FHEMCMS_FRITZ_MESH_LIMIT{$job->{name}} = $job->{until};
    Log3($job->{name}, 2, "FHEMCMS: FritzSmart-Mesh-Snapshot fehlgeschlagen ($code)") if (defined(&Log3));
}

sub FHEMCMS_FritzMeshScalar {
    my ($value, $max) = @_;
    return 1 if (!defined($value));
    return 1 if (blessed($value) && JSON::PP::is_bool($value));
    return 0 if (ref($value) || length($value) > $max || $value =~ /[\x00-\x1f\x7f]/);
    return 1;
}

sub FHEMCMS_FritzMeshFilter {
    my ($result) = @_;
    return (undef, 'request_failed') if (ref($result) ne 'HASH');
    return (undef, 'authentication_failed') if (exists($result->{AuthorizationRequired}));
    my $error = $result->{Error} // $result->{error};
    if (defined($error)) {
        return (undef, 'authentication_failed') if (!ref($error)
            && $error =~ /password|credentials|login attempts|boxuser|old sid/i);
        return (undef, 'request_failed');
    }
    my $data = $result->{data};
    return (undef, 'invalid_data') if (ref($data) ne 'HASH' || ref($data->{landevice}) ne 'ARRAY');
    return (undef, 'limit_exceeded') if (@{$data->{landevice}} > $MAX_DEVICES);
    my @devices;
    my $link_count = 0;
    for my $item (@{$data->{landevice}}) {
        return (undef, 'invalid_data') if (ref($item) ne 'HASH');
        my %device;
        for my $key (qw(UID name friendly_name vendorname mesh_UIDs online active ip)) {
            next if (!exists $item->{$key});
            my $value = $item->{$key};
            if ($key eq 'mesh_UIDs') {
                return (undef, 'invalid_data') if (!defined($value) || ref($value)
                    || !FHEMCMS_FritzMeshScalar($value, 512));
                $device{$key} = "$value";
            } else {
                return (undef, 'invalid_data') if (!FHEMCMS_FritzMeshScalar($value, 512));
                $device{$key} = $value;
            }
        }
        if (exists $item->{link_list} && defined $item->{link_list}
            && (ref($item->{link_list}) || $item->{link_list} ne '')) {
            return (undef, 'invalid_data') if (ref($item->{link_list}) ne 'ARRAY' || @{$item->{link_list}} > 64);
            my @lists;
            for my $list (@{$item->{link_list}}) {
                return (undef, 'invalid_data') if (ref($list) ne 'HASH' || ref($list->{entry}) ne 'ARRAY'
                    || @{$list->{entry}} > 128);
                $link_count += @{$list->{entry}};
                return (undef, 'limit_exceeded') if ($link_count > 8192);
                my @entries;
                for my $entry (@{$list->{entry}}) {
                    return (undef, 'invalid_data') if (ref($entry) ne 'HASH');
                    my %link;
                    for my $key (qw(is_uplink is_connected remote_dev_mesh_uid media_type)) {
                        next if (!exists $entry->{$key});
                        return (undef, 'invalid_data') if (!FHEMCMS_FritzMeshScalar($entry->{$key}, 128));
                        $link{$key} = $entry->{$key};
                    }
                    push @entries, \%link;
                }
                push @lists, {entry => \@entries};
            }
            $device{link_list} = \@lists;
        }
        push @devices, \%device;
    }
    my $encoded = eval { FHEMCMS_FritzMeshJson({status => 'done', devices => \@devices}) };
    return (undef, 'invalid_data') if ($@ || !defined($encoded));
    return (undef, 'limit_exceeded') if (length($encoded) > $MAX_BYTES);
    return ($encoded, undef);
}

sub FHEMCMS_FritzMeshWorker {
    my ($id) = @_;
    my $job = FHEMCMS_FritzMeshCurrent($id);
    return "$id|worker_failed" if (!$job);
    close(delete $job->{reader}) if ($job->{reader});
    my $writer = $job->{writer};
    my ($result, $code);
    {
        no warnings 'redefine';
        local *Fritz::Fritz_Log = sub { return; };
        local *main::Log = sub { return; };
        local *main::Log3 = sub { return; };
        local $SIG{__WARN__} = sub { return; };
        my $source = $defs{$job->{name}};
        my $path = $source->{fhem}{fwVersion} < 810 ? 'generic?ui=landevice' : 'generic/landevice';
        $result = eval { Fritz::Fritz_call_javaScript($source, $path) };
        $code = 'request_failed' if ($@);
    }
    my $payload;
    ($payload, $code) = FHEMCMS_FritzMeshFilter($result) if (!$code);
    return "$id|$code" if ($code);
    my $frame = pack('N', length($payload)) . $payload;
    my $offset = 0;
    local $SIG{PIPE} = 'IGNORE';
    while ($offset < length($frame)) {
        my $count = syswrite($writer, $frame, 4096, $offset);
        next if (!defined($count) && $! == EINTR);
        return "$id|worker_failed" if (!defined($count) || !$count);
        $offset += $count;
    }
    close($writer);
    return "$id|ok";
}

sub FHEMCMS_FritzMeshRead {
    my ($watch) = @_;
    my $job = $watch->{job};
    return if (!$job || $job->{status} ne 'pending');
    return if (!FHEMCMS_FritzMeshCurrent("$job->{name}|$job->{token}"));
    my $count = sysread($job->{reader}, my $chunk, 8192);
    return if (!defined($count) && $! == EINTR);
    if (!defined($count) || !$count) {
        delete $selectlist{$watch};
        close(delete $job->{reader});
        delete $job->{watch};
        $job->{eof} = 1;
        FHEMCMS_FritzMeshFail($job, 'worker_failed') if ($job->{done});
        return;
    }
    $job->{buffer} .= $chunk;
    if (length($job->{buffer}) >= 4) {
        my $length = unpack('N', substr($job->{buffer}, 0, 4));
        if ($length > $MAX_BYTES || length($job->{buffer}) > $length + 4) {
            FHEMCMS_FritzMeshFail($job, 'limit_exceeded');
            return;
        }
        if (length($job->{buffer}) == $length + 4) {
            $job->{payload} = substr($job->{buffer}, 4);
            delete $selectlist{$watch};
            close(delete $job->{reader});
            delete $job->{watch};
            delete $job->{buffer};
            FHEMCMS_FritzMeshFinish($job);
        }
    }
}

sub FHEMCMS_FritzMeshFinish {
    my ($job) = @_;
    return if (!$job->{done} || !defined($job->{payload}));
    my $decoded = eval { JSON::PP->new->utf8->decode($job->{payload}) };
    if ($@ || ref($decoded) ne 'HASH' || ($decoded->{status} // '') ne 'done'
        || ref($decoded->{devices}) ne 'ARRAY') {
        FHEMCMS_FritzMeshFail($job, 'invalid_data');
        return;
    }
    $job->{status} = 'done';
    RemoveInternalTimer($job, 'FHEMCMS_FritzMeshExpire') if (defined(&RemoveInternalTimer));
    $job->{response} = delete $job->{payload};
    $job->{until} = Time::HiRes::time() + $SUCCESS_DELAY;
    $FHEMCMS_FRITZ_MESH_LIMIT{$job->{name}} = $job->{until};
}

sub FHEMCMS_FritzMeshDone {
    my ($result) = @_;
    return if (!defined($result) || $result !~ /\A(.+)\|(ok|authentication_failed|request_failed|invalid_data|limit_exceeded|worker_failed)\z/);
    my ($id, $code) = ($1, $2);
    my $job = FHEMCMS_FritzMeshCurrent($id) or return;
    return FHEMCMS_FritzMeshFail($job, $code) if ($code ne 'ok');
    $job->{done} = 1;
    return FHEMCMS_FritzMeshFail($job, 'worker_failed') if ($job->{eof} && !defined($job->{payload}));
    FHEMCMS_FritzMeshFinish($job);
}

sub FHEMCMS_FritzMeshAbort {
    my ($id) = @_;
    my $job = FHEMCMS_FritzMeshCurrent($id) or return;
    FHEMCMS_FritzMeshFail($job, 'timeout');
}

sub FHEMCMS_FritzMeshExpire {
    my ($job) = @_;
    return if (!$job || !FHEMCMS_FritzMeshCurrent("$job->{name}|$job->{token}"));
    my $worker = delete $job->{worker};
    FHEMCMS_FritzMeshFail($job, 'timeout');
    BlockingKill($worker) if ($worker);
}

1;
