package main;

use strict;
use warnings;
use IO::Socket::INET ();
use Socket qw(SOL_SOCKET SO_ERROR);
use Time::HiRes ();

our %selectlist;

sub FHEMCMS_SatHttpStart {
    my ($host, $transponder, $callback, $includeData) = @_;
    return (undef, 'Ungueltige private SAT>IP-Adresse') if (!FHEMCMS_NetworkProbePrivateIp($host));
    return (undef, 'Ungueltiger SAT>IP-Callback') if (ref($callback) ne 'CODE');
    return (undef, 'SAT>IP-HTTP-Eventloop ist nicht verfuegbar')
        if (!defined(&InternalTimer) || !defined(&RemoveInternalTimer));
    return (undef, 'Ungueltiger Transponder') if (ref($transponder) ne 'HASH');
    for my $field (qw(src freq pol msys mtype sr position fec)) {
        return (undef, "Transponderfeld $field fehlt")
            if (!defined($transponder->{$field}) || ref($transponder->{$field}));
    }
    return (undef, 'Ungueltige Transponderparameter')
        if ($transponder->{src} !~ /\A[1-4]\z/
            || $transponder->{freq} !~ /\A1[0-2][0-9]{3}(?:\.[0-9]{1,3})?\z/
            || $transponder->{pol} !~ /\A[hv]\z/
            || $transponder->{msys} !~ /\A(?:dvbs|dvbs2)\z/
            || $transponder->{mtype} !~ /\A(?:qpsk|8psk)\z/
            || $transponder->{sr} !~ /\A[1-9][0-9]{3,4}\z/
            || $transponder->{fec} !~ /\A(?:12|23|34|56|78|89|910)\z/
            || $transponder->{position} !~ /\A(?:192|130|282)\z/);
    my $request = {host => $host, transponder => {%{$transponder}}, callback => $callback,
        psi => {}, packets => {}, phase => 0, includeData => $includeData};
    $request->{NAME} = "FHEMCMS_SatHttp:$request";
    my $error = FHEMCMS_SatHttpOpen($request, [0, 16, 17]);
    return (undef, $error) if (defined($error));
    return ($request, undef);
}

sub FHEMCMS_SatHttpOpen {
    my ($request, $pids) = @_;
    my $t = $request->{transponder};
    my $path = "/?src=$t->{src}&freq=$t->{freq}&pol=$t->{pol}&ro=0.35"
        . "&msys=$t->{msys}&mtype=$t->{mtype}&plts=off&sr=$t->{sr}"
        . "&fec=$t->{fec}&specinv=0&pids=" . join(',', @{$pids});
    return 'Zu viele SAT>IP-PIDs' if (length($path) > 4096);
    my $socket = IO::Socket::INET->new(PeerAddr => $request->{host}, PeerPort => 80,
        Proto => 'tcp', Blocking => 0);
    return 'SAT>IP-HTTP-Verbindung konnte nicht geoeffnet werden' if (!$socket);
    $request->{socket} = $socket;
    $request->{FD} = $socket->fileno();
    $request->{out} = "GET $path HTTP/1.0\r\nHost: $request->{host}\r\nConnection: close\r\n\r\n";
    $request->{header} = '';
    $request->{bytes} = 0;
    $request->{body} = '';
    $request->{aligned} = 0;
    $request->{directWriteFn} = \&FHEMCMS_SatHttpWrite;
    $selectlist{$request} = $request;
    InternalTimer(Time::HiRes::time() + ($request->{phase} ? 15 : 5),
        'FHEMCMS_SatHttpTimeout', $request, 0);
    return undef;
}

sub FHEMCMS_SatHttpDisconnect {
    my ($request) = @_;
    RemoveInternalTimer($request, 'FHEMCMS_SatHttpTimeout');
    delete($selectlist{$request});
    delete($request->{directReadFn});
    delete($request->{directWriteFn});
    delete($request->{FD});
    my $socket = delete($request->{socket});
    close($socket) if ($socket);
    return;
}

sub FHEMCMS_SatHttpFinish {
    my ($request, $error, $channels, $transponders, $inherited) = @_;
    my $callback = delete($request->{callback});
    return if (ref($callback) ne 'CODE');
    FHEMCMS_SatHttpDisconnect($request);
    $callback->($channels, $error, $transponders, $inherited);
    return;
}

sub FHEMCMS_SatHttpWrite {
    my ($request) = @_;
    return if (!$request->{callback});
    my $socketError = getsockopt($request->{socket}, SOL_SOCKET, SO_ERROR);
    return FHEMCMS_SatHttpFinish($request, 'SAT>IP-HTTP-Verbindung fehlgeschlagen')
        if (!defined($socketError) || unpack('i', $socketError));
    my $written = syswrite($request->{socket}, $request->{out});
    return if (!defined($written) && ($!{EAGAIN} || $!{EWOULDBLOCK} || $!{EINTR}));
    return FHEMCMS_SatHttpFinish($request, 'SAT>IP-HTTP-Anfrage konnte nicht gesendet werden')
        if (!defined($written) || !$written);
    substr($request->{out}, 0, $written, '');
    if ($request->{out} eq '') {
        delete($request->{directWriteFn});
        $request->{directReadFn} = \&FHEMCMS_SatHttpRead;
    }
    return;
}

sub FHEMCMS_SatHttpRead {
    my ($request) = @_;
    return if (!$request->{callback});
    my $read = sysread($request->{socket}, my $chunk, 32768);
    return if (!defined($read) && ($!{EAGAIN} || $!{EWOULDBLOCK} || $!{EINTR}));
    return FHEMCMS_SatHttpFinish($request, 'SAT>IP-HTTP-Daten konnten nicht gelesen werden')
        if (!defined($read));
    return FHEMCMS_SatHttpPhaseDone($request, 'eof') if (!$read);
    if (defined($request->{header})) {
        $request->{header} .= $chunk;
        my $end = index($request->{header}, "\r\n\r\n");
        return FHEMCMS_SatHttpFinish($request, 'Ungueltiger SAT>IP-HTTP-Header')
            if (($end < 0 && length($request->{header}) > 16384) || $end > 16384);
        return if ($end < 0);
        my $header = substr($request->{header}, 0, $end);
        $chunk = substr($request->{header}, $end + 4);
        delete($request->{header});
        return FHEMCMS_SatHttpFinish($request, 'Ungueltige SAT>IP-HTTP-Antwort')
            if ($header !~ /\AHTTP\/1\.[01] 200(?:[ \t][^\r\n]*)?(?:\r\n|\z)/
                || $header =~ /\r\n(?:transfer-encoding|content-encoding):/i);
    }
    my $remaining = 524288 - $request->{bytes};
    $chunk = substr($chunk, 0, $remaining) if (length($chunk) > $remaining);
    $request->{bytes} += length($chunk);
    $request->{body} .= $chunk;
    if (!$request->{aligned}) {
        while (length($request->{body}) >= 377) {
            if (substr($request->{body}, 0, 1) eq "\x47"
                && substr($request->{body}, 188, 1) eq "\x47"
                && substr($request->{body}, 376, 1) eq "\x47") {
                $request->{aligned} = 1;
                last;
            }
            substr($request->{body}, 0, 1, '');
        }
    }
    while ($request->{aligned} && length($request->{body}) >= 188) {
        my $packet = substr($request->{body}, 0, 188, '');
        return FHEMCMS_SatHttpFinish($request, 'Ungueltige MPEG-TS-Synchronisation')
            if (substr($packet, 0, 1) ne "\x47");
        my $pid = unpack('n', substr($packet, 1, 2)) & 0x1fff;
        if (!$request->{phase} && !$request->{probe} && $pid == 0x1fff) {
            $request->{bytes} -= 188;
            next;
        }
        next if ($pid != 0 && $pid != 16 && $pid != 17 && !exists($request->{psi}{pids}{$pid}));
        my ($sections, $error) = FHEMCMS::SatPsi::packets($request->{packets}, $packet);
        return FHEMCMS_SatHttpFinish($request, $error) if (defined($error));
        for my $section (@{$sections}) {
            my $previousNit = $request->{psi}{nit};
            $error = FHEMCMS::SatPsi::collect($request->{psi}, $pid, $section);
            return FHEMCMS_SatHttpFinish($request, $error) if (defined($error));
            if ($previousNit && $request->{psi}{nit} && $previousNit != $request->{psi}{nit}) {
                $request->{nitChanges}++;
            }
            if (!$request->{phase} && !$request->{probe}
                && (($pid == 0 && ord(substr($section, 0, 1)) == 0)
                    || ($pid == 17 && ord(substr($section, 0, 1)) == 0x42))) {
                $request->{probe} = 1;
                RemoveInternalTimer($request, 'FHEMCMS_SatHttpTimeout');
                InternalTimer(Time::HiRes::time() + 3, 'FHEMCMS_SatHttpTimeout', $request, 0);
            }
        }
    }
    if ($request->{phase}) {
        my (undef, $error) = FHEMCMS::SatPsi::channels(
            $request->{psi}, $request->{transponder}{position}, $request->{includeData}, $request->{transponder});
        return FHEMCMS_SatHttpPhaseDone($request, 'complete') if (!defined($error));
    }
    return FHEMCMS_SatHttpPhaseDone($request, 'limit') if ($request->{bytes} >= 512000);
    return;
}

sub FHEMCMS_SatHttpTimeout {
    my ($request) = @_;
    return FHEMCMS_SatHttpFinish($request, 'Keine gueltigen PAT-/SDT-Daten innerhalb von 5 Sekunden')
        if (!$request->{phase} && !$request->{probe});
    FHEMCMS_SatHttpPhaseDone($request, 'timeout');
    return;
}

sub FHEMCMS_SatHttpPhaseDone {
    my ($request, $reason) = @_;
    return if (!$request->{callback});
    return FHEMCMS_SatHttpFinish($request, 'SAT>IP-HTTP-Antwort unvollstaendig')
        if (defined($request->{header}));
    if (!$request->{phase}) {
        my $pat = $request->{psi}{pat};
        return FHEMCMS_SatHttpFinish($request, 'Unvollstaendige SAT>IP-PAT')
            if (!$pat || scalar(keys %{$pat->{sections}}) != $pat->{last} + 1);
        my @pids = sort { $a <=> $b } keys %{$request->{psi}{pids} || {}};
        return FHEMCMS_SatHttpFinish($request, 'Keine SAT>IP-Programme gefunden') if (!@pids);
        FHEMCMS_SatHttpDisconnect($request);
        $request->{phase} = 1;
        $request->{packets} = {};
        my $error = FHEMCMS_SatHttpOpen($request, [0, 16, 17, @pids]);
        FHEMCMS_SatHttpFinish($request, $error) if (defined($error));
        return;
    }
    my ($channels, $error, $inherited) = FHEMCMS::SatPsi::channels(
        $request->{psi}, $request->{transponder}{position}, $request->{includeData},
        $request->{transponder}, ($reason // '') ne 'complete');
    if (defined($error) && $error eq 'Unvollstaendige nit-Tabelle') {
        my $nit = $request->{psi}{nit};
        $request->{nitDiagnostic} = {
            received => $nit ? scalar(keys %{$nit->{sections}}) : 0,
            expected => $nit ? $nit->{last} + 1 : 0,
            changes => $request->{nitChanges} || 0,
            reason => $reason,
        };
    }
    return FHEMCMS_SatHttpFinish($request, $error) if (defined($error));
    my $transponders = FHEMCMS::SatPsi::transponders($request->{psi});
    FHEMCMS_SatHttpFinish($request, undef, $channels, $transponders, $inherited);
    return;
}

1;