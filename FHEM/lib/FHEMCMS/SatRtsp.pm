package FHEMCMS::SatRtsp;

use strict;
use warnings;
use IO::Select ();
use IO::Socket::INET ();
use File::Basename ();
use File::Spec ();
use Errno qw(EINTR);
use Socket qw(INADDR_ANY inet_ntoa pack_sockaddr_in sockaddr_in);
use Time::HiRes ();
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'SatPsi.pm');

sub _request {
    my ($socket, $method, $url, $sequence, $headers, $cancelled) = @_;
    my $request = "$method $url RTSP/1.0\r\nCSeq: $sequence\r\n"
        . join('', map { "$_: $headers->{$_}\r\n" } sort keys %{$headers}) . "\r\n";
    my $deadline = Time::HiRes::time() + 3;
    my $select = IO::Select->new($socket);
    while (length($request)) {
        return (undef, 'SAT>IP-Suchlauf abgebrochen') if ($cancelled && $cancelled->());
        my $remaining = $deadline - Time::HiRes::time();
        return (undef, 'RTSP-Anfrage hat das Zeitlimit ueberschritten')
            if ($remaining <= 0);
        next if (!$select->can_write($remaining > 0.2 ? 0.2 : $remaining));
        my $count = syswrite($socket, $request);
        next if (!defined($count) && $! == EINTR);
        return (undef, 'RTSP-Anfrage konnte nicht gesendet werden') if (!defined($count) || !$count);
        substr($request, 0, $count, '');
    }
    my $buffer = '';
    while (1) {
        return (undef, 'SAT>IP-Suchlauf abgebrochen') if ($cancelled && $cancelled->());
        my $remaining = $deadline - Time::HiRes::time();
        return (undef, 'RTSP-Antwort hat das Zeitlimit ueberschritten')
            if ($remaining <= 0);
        next if (!$select->can_read($remaining > 0.2 ? 0.2 : $remaining));
        my $count = sysread($socket, my $chunk, 4096);
        next if (!defined($count) && $! == EINTR);
        return (undef, 'RTSP-Verbindung wurde geschlossen') if (!defined($count) || !$count);
        $buffer .= $chunk;
        my ($status, $value) = response($buffer, $sequence);
        next if ($status eq 'pending');
        return $status eq 'done' ? ($value, undef) : (undef, $value);
    }
}

sub _udp_socket {
    my $socket = IO::Socket::INET->new(Proto => 'udp');
    return (undef, 'RTP-Socket konnte nicht geoeffnet werden') if (!$socket);
    if (!$socket->bind(pack_sockaddr_in(0, INADDR_ANY))) {
        close($socket);
        return (undef, 'RTP-Socket konnte nicht gebunden werden');
    }
    return ($socket, undef);
}

sub _udp_pair {
    for (1 .. 32) {
        my ($first, $error) = _udp_socket();
        return (undef, undef, $error) if (defined($error));
        my $port = $first->sockport;
        my $otherPort = $port % 2 ? $port - 1 : $port + 1;
        if (!$otherPort) { close($first); next; }
        my $second = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '0.0.0.0', LocalPort => $otherPort);
        return $port % 2 ? ($second, $first, undef) : ($first, $second, undef) if ($second);
        close($first);
    }
    return (undef, undef, 'RTP-Portpaar konnte nicht geoeffnet werden');
}

sub _connect {
    my ($host) = @_;
    return IO::Socket::INET->new(Proto => 'tcp', PeerAddr => $host, PeerPort => 554, Timeout => 3);
}

sub scan_transponder {
    my ($host, $transponder, $duration, $cancelled, $includeData) = @_;
    local $SIG{PIPE} = 'IGNORE';
    return (undef, 'Ungueltige Abbruchfunktion') if (defined($cancelled) && ref($cancelled) ne 'CODE');
    return (undef, 'SAT>IP-Suchlauf abgebrochen') if ($cancelled && $cancelled->());
    return (undef, 'Ungueltige SAT>IP-Adresse')
        if (!defined($host) || ref($host) || !main::FHEMCMS_NetworkProbePrivateIp($host));
    return (undef, 'Ungueltiger Transponder') if (ref($transponder) ne 'HASH');
    for my $field (qw(src freq pol msys mtype sr position)) {
        return (undef, "Transponderfeld $field fehlt") if (!defined($transponder->{$field}) || ref($transponder->{$field}));
    }
    return (undef, 'Ungueltige Transponderparameter')
        if ($transponder->{src} !~ /\A[1-4]\z/ || $transponder->{freq} !~ /\A1[0-2][0-9]{3}(?:\.[0-9]{1,3})?\z/
            || $transponder->{pol} !~ /\A[hv]\z/ || $transponder->{msys} !~ /\A(?:dvbs|dvbs2)\z/
            || $transponder->{mtype} !~ /\A(?:qpsk|8psk)\z/
            || $transponder->{sr} !~ /\A[1-9][0-9]{3,4}\z/
            || $transponder->{position} !~ /\A(?:192|130|282)\z/
            || !defined($duration) || ref($duration) || $duration !~ /\A[1-9][0-9]?\z/ || $duration > 30);
    my ($rtp, $rtcp, $socketError) = _udp_pair();
    return (undef, $socketError) if (defined($socketError));
    my $control = _connect($host);
    if (!$control) {
        close($rtp); close($rtcp);
        return (undef, 'SAT>IP-RTSP-Verbindung fehlgeschlagen');
    }
    my $port = $rtp->sockport;
    my $url = "rtsp://$host:554/?src=$transponder->{src}&freq=$transponder->{freq}"
        . "&pol=$transponder->{pol}&msys=$transponder->{msys}&mtype=$transponder->{mtype}"
        . "&sr=$transponder->{sr}&pids=all";
    my ($setup, $error) = _request($control, 'SETUP', $url, 1,
        {Transport => "RTP/AVP;unicast;client_port=$port-" . ($port + 1)});
    $error = "RTSP-SETUP: $error" if (defined($error));
    my $session;
    if (!$error) {
        ($session) = ($setup->{session} // '') =~ /\A([A-Za-z0-9_.-]{1,128})(?:;[^\r\n]*)?\z/;
        $error = 'Ungueltige SAT>IP-RTSP-Sitzung' if (!defined($session));
    }
    if (!$error) {
        my $transport = $setup->{transport} // '';
        my $rtcpPort = $port + 1;
        $error = 'Ungueltiger SAT>IP-RTP-Transport'
            if ($transport !~ /\ARTP\/AVP(?:\/UDP)?;unicast(?:;[A-Za-z0-9_.=-]+)*\z/i
                || $transport !~ /(?:\A|;)client_port=$port-$rtcpPort(?:;|\z)/i);
    }
    my $streamUrl = $url;
    if (!$error && exists($setup->{'com.ses.streamid'})) {
        my $id = $setup->{'com.ses.streamid'};
        if ($id !~ /\A[0-9]{1,10}\z/) { $error = 'Ungueltige SAT>IP-Streamkennung'; }
        else { $streamUrl = "rtsp://$host:554/stream=$id"; }
    }
    my (%psi, %packetState, $channels, $transponders, $inherited);
    if (!$error) {
        (undef, $error) = _request($control, 'PLAY', $streamUrl, 2, {Session => $session}, $cancelled);
        $error = "RTSP-PLAY: $error" if (defined($error) && $error ne 'SAT>IP-Suchlauf abgebrochen');
    }
    if (!$error) {
        my $deadline = Time::HiRes::time() + $duration;
        my $select = IO::Select->new($rtp);
        while (Time::HiRes::time() < $deadline) {
            if ($cancelled && $cancelled->()) { $error = 'SAT>IP-Suchlauf abgebrochen'; last; }
            my $remaining = $deadline - Time::HiRes::time();
            last if ($remaining <= 0);
            next if (!$select->can_read($remaining > 0.2 ? 0.2 : $remaining));
            my $peer = $rtp->recv(my $datagram, 65535);
            if (!defined($peer)) { $error = 'RTP-Paket konnte nicht gelesen werden'; last; }
            my (undef, $address) = sockaddr_in($peer);
            next if (inet_ntoa($address) ne $host);
            my ($parsed, $rtpError) = rtp($datagram);
            if ($rtpError) { $error = $rtpError; last; }
            my $payload = $parsed->{payload};
            for (my $offset = 0; $offset < length($payload); $offset += 188) {
                my $packet = substr($payload, $offset, 188);
                my ($high, $low) = unpack('CC', substr($packet, 1, 2));
                my $pid = (($high & 31) << 8) | $low;
                next if ($pid != 0 && $pid != 16 && $pid != 17 && !exists($psi{pids}{$pid}));
                my ($sections, $packetError) = FHEMCMS::SatPsi::packets(\%packetState, $packet);
                if ($packetError) { $error = $packetError; last; }
                for my $section (@{$sections}) {
                    my $collectError = FHEMCMS::SatPsi::collect(\%psi, $pid, $section);
                    if ($collectError) { $error = $collectError; last; }
                }
                $error = 'SAT>IP-Suchlauf abgebrochen' if (!$error && $cancelled && $cancelled->());
                last if ($error);
            }
            last if ($error);
            my ($found, $resultError) = FHEMCMS::SatPsi::channels(\%psi, $transponder->{position}, $includeData, $transponder);
            if (!$resultError) {
                $channels = $found;
                $transponders = FHEMCMS::SatPsi::transponders(\%psi);
                last;
            }
        }
        if (!$error && !defined($channels)) {
            my ($found, $resultError, $usedProvenance) = FHEMCMS::SatPsi::channels(
                \%psi, $transponder->{position}, $includeData, $transponder, 1);
            if (!$resultError) {
                $channels = $found;
                $transponders = FHEMCMS::SatPsi::transponders(\%psi);
                $inherited = $usedProvenance;
            } else {
                $error = "Keine vollstaendigen und positionsbestaetigten Senderdaten empfangen: $resultError";
            }
        }
    }
    if (defined($session)) {
        my (undef, $teardownError) = _request($control, 'TEARDOWN', $streamUrl, 3, {Session => $session});
        $error = join('; ', grep { defined($_) && $_ ne '' } ($error, $teardownError));
        $error = undef if ($error eq '');
    }
    close($control); close($rtp); close($rtcp);
    return (undef, $error) if (defined($error));
    return ($channels, undef, $transponders, $inherited);
}

sub response {
    my ($buffer, $expected) = @_;
    return ('error', 'RTSP-Antwort ist zu gross') if (length($buffer) > 32768);
    return ('pending') if ($buffer !~ /\r\n\r\n/);
    my ($header, $body) = split(/\r\n\r\n/, $buffer, 2);
    my @lines = split(/\r\n/, $header);
    return ('error', 'Ungueltige RTSP-Antwort')
        if (!@lines || shift(@lines) !~ /\ARTSP\/1\.0 200(?:[ \t][^\r\n]*)?\z/);
    my %headers;
    for my $line (@lines) {
        return ('error', 'Ungueltiger RTSP-Header') if ($line !~ /\A([A-Za-z0-9.-]+):[ \t]*(.*?)[ \t]*\z/);
        my ($name, $value) = (lc($1), $2);
        return ('error', 'Mehrdeutiger RTSP-Header') if (exists($headers{$name}));
        $headers{$name} = $value;
    }
    return ('error', 'Ungueltige RTSP-Sequenz')
        if (!defined($headers{cseq}) || $headers{cseq} ne "$expected");
    my $length = $headers{'content-length'} // 0;
    return ('error', 'Ungueltige RTSP-Laenge') if ($length !~ /\A[0-9]{1,5}\z/ || $length > 16384);
    return ('pending') if (length($body) < $length);
    return ('error', 'Unerwartete RTSP-Folgedaten') if (length($body) != $length);
    return ('done', \%headers);
}

sub rtp {
    my ($datagram) = @_;
    return (undef, 'Ungueltiges RTP-Paket') if (!defined($datagram) || ref($datagram) || length($datagram) < 12);
    my ($first, $type, $sequence, $timestamp, $ssrc) = unpack('CCnNN', substr($datagram, 0, 12));
    return (undef, 'Ungueltige RTP-Version oder Payload') if (($first >> 6) != 2 || ($type & 0x7f) != 33);
    my $offset = 12 + 4 * ($first & 15);
    return (undef, 'Unvollstaendige RTP-Quellen') if (length($datagram) < $offset);
    if ($first & 0x10) {
        return (undef, 'Unvollstaendige RTP-Erweiterung') if (length($datagram) < $offset + 4);
        my $words = unpack('n', substr($datagram, $offset + 2, 2));
        $offset += 4 + 4 * $words;
        return (undef, 'Ungueltige RTP-Erweiterung') if (length($datagram) < $offset);
    }
    my $length = length($datagram) - $offset;
    if ($first & 0x20) {
        return (undef, 'Ungueltiges RTP-Padding') if (!$length);
        my $padding = ord(substr($datagram, -1, 1));
        return (undef, 'Ungueltiges RTP-Padding') if (!$padding || $padding > $length);
        $length -= $padding;
    }
    return (undef, 'Ungueltige MPEG-TS-Nutzlast') if (!$length || $length % 188);
    my $payload = substr($datagram, $offset, $length);
    for (my $index = 0; $index < length($payload); $index += 188) {
        return (undef, 'Ungueltige MPEG-TS-Synchronisierung') if (ord(substr($payload, $index, 1)) != 0x47);
    }
    return ({sequence => $sequence, ssrc => $ssrc, payload => $payload}, undef);
}

1;
