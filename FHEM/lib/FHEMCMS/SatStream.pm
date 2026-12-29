package main;

use strict;
use warnings;
use Encode ();
use IO::Select ();
use IO::Socket::INET ();
use MIME::Base64 qw(encode_base64 decode_base64);
use Socket qw(inet_aton inet_ntoa);
use Time::HiRes ();

our (%attr, %defs, %selectlist, %FW_webArgs, @FW_httpheader, $FW_chash, $FW_headerlines, $FW_wname);
our %FHEMCMS_SAT_STREAMS;
our %FHEMCMS_SAT_DISCOVERY_JOBS;
our (%FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE, %FHEMCMS_SAT_ENIGMA_EPG_CACHE);
our $FHEMCMS_SAT_STREAM_SEQUENCE;
our $FHEMCMS_SAT_DISCOVERY_SEQUENCE;
$FHEMCMS_SAT_STREAM_SEQUENCE //= 0;
$FHEMCMS_SAT_DISCOVERY_SEQUENCE //= 0;

sub FHEMCMS_SatCapabilities {
    my ($capabilities) = @_;
    return (undef, 'Ungueltige SAT>IP-Tunerangabe')
        if (!defined($capabilities) || ref($capabilities) || length($capabilities) > 256);
    my @entries = split(/,/, $capabilities, -1);
    return (undef, 'Ungueltige SAT>IP-Tunerangabe') if (!@entries || @entries > 16);
    my (@tuners, %seen);
    for my $entry (@entries) {
        $entry =~ s/\A\s+|\s+\z//g;
        my ($type, $count) = $entry =~ /\A(DVBS2|DVBS|DVBC|DVBT2|DVBT)-([1-9][0-9]?)\z/;
        return (undef, 'Nicht unterstuetzte oder ungueltige SAT>IP-Tunerangabe')
            if (!defined($type) || $seen{$type}++);
        push(@tuners, {type => $type, count => 0 + $count});
    }
    return (\@tuners, undef);
}

sub FHEMCMS_SatIPStreamCommand {
    my ($host, $channel) = @_;
    return (undef, 'Ungueltige private SAT>IP-Adresse')
        if (!FHEMCMS_NetworkProbePrivateIp($host));
    return (undef, 'Ungueltiger SAT>IP-Sender') if (ref($channel) ne 'HASH');
    for my $field (qw(src freq pol msys sr pmt apid kind)) {
        return (undef, "SAT>IP-Senderfeld $field fehlt")
            if (!defined($channel->{$field}) || ref($channel->{$field}));
    }
    return (undef, 'Ungueltige SAT>IP-Satellitenposition')
        if ($channel->{src} !~ /\A[1-9][0-9]{0,2}\z/ || $channel->{src} > 255);
    return (undef, 'Ungueltige SAT>IP-Frequenz')
        if ($channel->{freq} !~ /\A(?:[1-9][0-9]{0,4})(?:\.[0-9]{1,3})?\z/
            || $channel->{freq} > 30000);
    return (undef, 'Ungueltige SAT>IP-Polarisation')
        if ($channel->{pol} !~ /\A(?:h|v|l|r)\z/);
    return (undef, 'Ungueltiges SAT>IP-Empfangssystem')
        if ($channel->{msys} !~ /\A(?:dvbs|dvbs2)\z/);
    return (undef, 'Ungueltige SAT>IP-Symbolrate')
        if ($channel->{sr} !~ /\A[1-9][0-9]{0,5}\z/ || $channel->{sr} > 100000);
    return (undef, 'Ungueltiger SAT>IP-Sendertyp')
        if ($channel->{kind} !~ /\A(?:tv|radio)\z/);
    my @fields = qw(pmt apid);
    push(@fields, 'vpid') if ($channel->{kind} eq 'tv');
    return (undef, 'Radio-Sender darf keine Video-PID enthalten')
        if ($channel->{kind} eq 'radio' && exists($channel->{vpid})
            && defined($channel->{vpid}) && (ref($channel->{vpid}) || $channel->{vpid} ne ''));
    my %seen;
    for my $field (@fields) {
        my $pid = $channel->{$field};
        return (undef, "Ungueltige SAT>IP-PID $field")
            if (!defined($pid) || ref($pid) || $pid !~ /\A[1-9][0-9]{0,3}\z/
                || $pid > 8190 || $seen{$pid}++);
    }
    my @pids = (0, $channel->{pmt});
    push(@pids, $channel->{vpid}) if ($channel->{kind} eq 'tv');
    push(@pids, $channel->{apid});
    my $url = "rtsp://$host:554/?src=$channel->{src}&freq=$channel->{freq}"
        . "&pol=$channel->{pol}&msys=$channel->{msys}&sr=$channel->{sr}&pids=" . join(',', @pids);
    my @command = ('ffmpeg', '-rtsp_transport', 'tcp', '-i', $url);
    push(@command, $channel->{kind} eq 'tv' ? ('-c:v', 'copy') : ('-vn'));
    push(@command, '-c:a', 'aac', '-b:a', '192k', '-f', 'mpegts', 'pipe:1');
    return (\@command, undef);
}

sub FHEMCMS_SatDescriptionLocation {
    my ($url, $ip) = @_;
    return (undef, 'SAT>IP-Server benoetigt eine private IPv4-Adresse')
        if (!FHEMCMS_NetworkProbePrivateIp($ip));
    my $parts = FHEMCMS_NetworkProbeUrlParts($url, $ip);
    return (undef, 'Ungueltige SAT>IP-Beschreibungsadresse')
        if (!$parts || $parts->{scheme} ne 'http' || $parts->{path} eq '');
    return ($parts, undef);
}

sub FHEMCMS_SatDescriptionParse {
    my ($xml, $host, $port) = @_;
    return (undef, 'Ungueltige SAT>IP-Beschreibung')
        if (!defined($xml) || ref($xml) || length($xml) > 65536 || $xml =~ /\x00|<!\s*(?:DOCTYPE|ENTITY)\b/i
            || !FHEMCMS_NetworkProbePrivateIp($host) || !defined($port) || ref($port)
            || $port !~ /\A[1-9][0-9]{0,4}\z/ || $port > 65535);
    my $available = eval { require XML::Parser; 1 };
    return (undef, 'XML::Parser ist fuer die SAT>IP-Erkennung nicht verfuegbar') if (!$available);
    my (@stack, %values, $field, $text);
    my %upnp = map { $_ => 1 } qw(deviceType friendlyName modelName modelNumber serialNumber);
    my $ok = eval {
        my $parser = XML::Parser->new(Namespaces => 1, Handlers => {
            Start => sub {
                my ($expat, $name) = @_;
                die "XML zu tief" if @stack >= 32;
                my $namespace = $expat->namespace($name) // '';
                push(@stack, [$name, $namespace]);
                return if (@stack != 3 || $stack[0][0] ne 'root'
                    || $stack[0][1] ne 'urn:schemas-upnp-org:device-1-0'
                    || $stack[1][0] ne 'device' || $stack[1][1] ne $stack[0][1]);
                return if (!(($upnp{$name} && $namespace eq $stack[0][1])
                    || ($name eq 'X_SATIPCAP' && $namespace eq 'urn:ses-com:satip')));
                die "Doppeltes XML-Feld" if exists($values{$name});
                $field = $name;
                $text = '';
            },
            Char => sub {
                my (undef, $part) = @_;
                return if (!defined($field));
                die "XML-Feld zu lang" if length($text) + length($part) > 256;
                $text .= $part;
            },
            End => sub {
                if (defined($field) && @stack == 3) {
                    $text =~ s/\A\s+|\s+\z//g;
                    die "Ungueltiges XML-Feld" if $text =~ /[\x00-\x1f\x7f]/;
                    $values{$field} = $text;
                    undef($field);
                }
                pop(@stack);
            },
            ExternEnt => sub { die "Externe XML-Entitaet nicht erlaubt" },
        });
        $parser->parse($xml);
        1;
    };
    return (undef, 'Ungueltige SAT>IP-XML-Beschreibung') if (!$ok);
    return (undef, 'Beschreibung ist kein SAT>IP-Server')
        if (($values{deviceType} // '') ne 'urn:ses-com:device:SatIPServer:1');
    return (undef, 'SAT>IP-Servername fehlt') if (!defined($values{friendlyName}) || $values{friendlyName} eq '');
    my ($tuners, $error) = FHEMCMS_SatCapabilities($values{X_SATIPCAP});
    return (undef, $error) if (defined($error));
    return ({
        host => $host, port => 0 + $port, friendlyName => $values{friendlyName},
        modelName => $values{modelName} // '', modelNumber => $values{modelNumber} // '',
        serialNumber => $values{serialNumber} // '', satipCap => $values{X_SATIPCAP}, tuners => $tuners,
    }, undef);
}

sub FHEMCMS_SatDescriptionFetch {
    my ($url, $host, $callback) = @_;
    return 'Ungueltiger SAT>IP-Callback' if (ref($callback) ne 'CODE');
    my ($location, $error) = FHEMCMS_SatDescriptionLocation($url, $host);
    return $error if (defined($error));
    return 'Nicht-blockierende HTTP-Verbindungen sind nicht verfuegbar' if (!defined(&HttpUtils_Connect));
    return 'SAT>IP-Erkennung ist mit globalem HTTP-Proxy nicht verfuegbar' if (($attr{global}{proxy} // '') ne '');
    my $request = {
        url => $url, timeout => 3, hideurl => 1, noConn2 => 1,
        satHost => $host, satPort => $location->{port}, satCallback => $callback,
        satRequest => "GET $location->{path} HTTP/1.0\r\nHost: $host:$location->{port}\r\n"
            . "Accept: text/xml, application/xml\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n",
        satResponse => '', callback => \&FHEMCMS_SatDescriptionConnected,
    };
    my $connectError = HttpUtils_Connect($request);
    return 'SAT>IP-Beschreibung konnte nicht abgerufen werden'
        if (defined($connectError) && $connectError ne '');
    return undef;
}

sub FHEMCMS_SatDescriptionFinish {
    my ($request, $error, $data) = @_;
    my $callback = delete($request->{satCallback});
    return if (ref($callback) ne 'CODE');
    RemoveInternalTimer($request);
    HttpUtils_Close($request);
    return $callback->(undef, $error) if (defined($error));
    my ($device, $parseError) = FHEMCMS_SatDescriptionParse($data, $request->{satHost}, $request->{satPort});
    return $callback->($device, $parseError);
}

sub FHEMCMS_SatDescriptionTimeout {
    my ($request) = @_;
    FHEMCMS_SatDescriptionFinish($request, 'SAT>IP-Beschreibung hat das Zeitlimit ueberschritten');
    return;
}

sub FHEMCMS_SatDescriptionConnected {
    my ($request, $error) = @_;
    return if (ref($request->{satCallback}) ne 'CODE');
    return FHEMCMS_SatDescriptionFinish($request, 'SAT>IP-Verbindung fehlgeschlagen')
        if ((defined($error) && $error ne '') || !$request->{conn});
    $request->{FD} = $request->{conn}->fileno();
    $request->{conn}->blocking(0);
    $request->{directWriteFn} = \&FHEMCMS_SatDescriptionWrite;
    $selectlist{$request} = $request;
    InternalTimer(Time::HiRes::time() + 3, 'FHEMCMS_SatDescriptionTimeout', $request, 0);
    return;
}

sub FHEMCMS_SatDescriptionWrite {
    my ($request) = @_;
    my $written = syswrite($request->{conn}, $request->{satRequest});
    return if (!defined($written) && ($!{EAGAIN} || $!{EWOULDBLOCK}));
    return FHEMCMS_SatDescriptionFinish($request, 'SAT>IP-Anfrage konnte nicht gesendet werden')
        if (!defined($written) || !$written);
    substr($request->{satRequest}, 0, $written, '');
    if ($request->{satRequest} eq '') {
        delete($request->{directWriteFn});
        $request->{directReadFn} = \&FHEMCMS_SatDescriptionRead;
    }
    return;
}

sub FHEMCMS_SatDescriptionHttpBody {
    my ($response, $eof) = @_;
    return ('error', 'SAT>IP-Antwort ist zu gross') if (length($response) > 81920);
    if ($response !~ /\A(.*?)\r?\n\r?\n(.*)\z/s) {
        return ('error', 'Ungueltiger SAT>IP-HTTP-Header') if ($eof || length($response) > 16384);
        return ('pending');
    }
    my ($header, $body) = ($1, $2);
    return ('error', 'Ungueltiger SAT>IP-HTTP-Header')
        if (length($header) > 16384 || $header !~ /\AHTTP\/1\.[01] 200(?:[ \t][^\r\n]*)?\r?\n/i);
    my (@length, @transfer, @encoding);
    for my $line (split(/\r?\n/, $header)) {
        if ($line =~ /\AContent-Length:/i) {
            return ('error', 'Ungueltige SAT>IP-Laengenangabe')
                if ($line !~ /\AContent-Length:[ \t]*([0-9]+)[ \t]*\z/i);
            push(@length, $1);
        }
        push(@transfer, $1) if ($line =~ /\ATransfer-Encoding:[ \t]*(.*?)[ \t]*\z/i);
        push(@encoding, $1) if ($line =~ /\AContent-Encoding:[ \t]*(.*?)[ \t]*\z/i);
    }
    return ('error', 'Ungueltige SAT>IP-HTTP-Kodierung')
        if (@length > 1 || @transfer > 1 || @encoding > 1
            || (@length && @transfer) || (@encoding && lc($encoding[0]) ne 'identity')
            || (@transfer && lc($transfer[0]) ne 'chunked'));
    if (@length) {
        return ('error', 'SAT>IP-Beschreibung ist zu gross')
            if (length($length[0]) > 5 || $length[0] > 65536);
        return ('error', 'Unvollstaendige SAT>IP-Beschreibung') if ($eof && length($body) < $length[0]);
        return ('pending') if (length($body) < $length[0]);
        return ('done', substr($body, 0, $length[0]));
    }
    if (@transfer) {
        my $decoded = '';
        while (1) {
            if ($body !~ s/\A([0-9a-fA-F]{1,6})(?:;[^\r\n]*)?\r\n//) {
                return $eof ? ('error', 'Ungueltige SAT>IP-Chunk-Kodierung') : ('pending');
            }
            my $size = hex($1);
            return ('error', 'SAT>IP-Beschreibung ist zu gross') if (length($decoded) + $size > 65536);
            if (!$size) {
                return ('done', $decoded) if ($body =~ /\A\r\n/ || $body =~ /\A[^\r\n]+(?:\r\n[^\r\n]+)*\r\n\r\n/);
                return $eof ? ('error', 'Unvollstaendige SAT>IP-Chunk-Kodierung') : ('pending');
            }
            return $eof ? ('error', 'Unvollstaendige SAT>IP-Chunk-Kodierung') : ('pending')
                if (length($body) < $size + 2);
            $decoded .= substr($body, 0, $size, '');
            return ('error', 'Ungueltige SAT>IP-Chunk-Kodierung') if (substr($body, 0, 2, '') ne "\r\n");
        }
    }
    return ('error', 'SAT>IP-Beschreibung ist zu gross') if (length($body) > 65536);
    return $eof ? ('done', $body) : ('pending');
}

sub FHEMCMS_SatDescriptionRead {
    my ($request) = @_;
    my $remaining = 81920 - length($request->{satResponse});
    my $read = sysread($request->{conn}, my $bytes, $remaining < 16384 ? $remaining + 1 : 16384);
    return if (!defined($read) && ($!{EAGAIN} || $!{EWOULDBLOCK}));
    return FHEMCMS_SatDescriptionFinish($request, 'SAT>IP-Antwort konnte nicht gelesen werden') if (!defined($read));
    $request->{satResponse} .= $bytes if ($read);
    my ($status, $value) = FHEMCMS_SatDescriptionHttpBody($request->{satResponse}, !$read);
    return if ($status eq 'pending');
    return FHEMCMS_SatDescriptionFinish($request, $status eq 'error' ? $value : undef,
        $status eq 'done' ? $value : undef);
}

sub FHEMCMS_SatDiscoveryResponse {
    my ($response, $ip) = @_;
    return (undef, 'Ungueltige SSDP-Antwort')
        if (!defined($response) || ref($response) || length($response) > 8192
            || $response !~ /\AHTTP\/1\.[01] 200(?:[ \t][^\r\n]*)?\r?\n/i);
    my %headers;
    for my $line (split(/\r?\n/, $response)) {
        last if ($line eq '');
        next if ($line !~ /\A([A-Za-z0-9-]+):[ \t]*(.*?)[ \t]*\z/);
        my ($name, $value) = (lc($1), $2);
        next if ($name ne 'st' && $name ne 'location');
        return (undef, 'Mehrdeutige SSDP-Antwort') if (exists($headers{$name}));
        $headers{$name} = $value;
    }
    return (undef, 'SSDP-Antwort gehoert nicht zu einem SAT>IP-Server')
        if (lc($headers{st} // '') ne 'urn:ses-com:device:satipserver:1');
    my $url = $headers{location};
    my ($location, $error) = FHEMCMS_SatDescriptionLocation($url, $ip);
    return (undef, $error) if (defined($error));
    return ({host => $ip, port => $location->{port}, location => $url}, undef);
}

sub FHEMCMS_SatDiscoverySearch {
    my $socket = IO::Socket::INET->new(Proto => 'udp', LocalAddr => '0.0.0.0', LocalPort => 0);
    return (undef, "SSDP-Socket konnte nicht geoeffnet werden: $!") if (!$socket);
    my $destination = Socket::sockaddr_in(1900, inet_aton('239.255.255.250'));
    my $request = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\n"
        . "MAN: \"ssdp:discover\"\r\nMX: 2\r\nST: urn:ses-com:device:SatIPServer:1\r\n\r\n";
    if (!$socket->send($request, 0, $destination)) {
        my $error = "SSDP-Suche konnte nicht gesendet werden: $!";
        close($socket);
        return (undef, $error);
    }
    my $select = IO::Select->new($socket);
    my $deadline = Time::HiRes::time() + 2;
    my (@devices, %seen);
    for (1 .. 256) {
        my $remaining = $deadline - Time::HiRes::time();
        last if ($remaining <= 0 || !$select->can_read($remaining));
        my $peer = $socket->recv(my $response, 8193);
        if (!defined($peer)) {
            next if ($!{EINTR});
            my $error = "SSDP-Antwort konnte nicht gelesen werden: $!";
            close($socket);
            return (undef, $error);
        }
        my (undef, $address) = Socket::sockaddr_in($peer);
        my ($device) = FHEMCMS_SatDiscoveryResponse($response, inet_ntoa($address));
        next if (!$device || $seen{$device->{location}}++);
        push(@devices, $device);
        last if (@devices >= 64);
    }
    close($socket);
    return (\@devices, undef);
}

sub FHEMCMS_SatDiscoveryWorker {
    my ($argument) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($argument // '')) };
    return '' if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{cms})
        || ($request->{token} // '') !~ /\A[0-9a-f]{64}\z/);
    my ($devices, $error) = FHEMCMS_SatDiscoverySearch();
    return encode_base64(JSON::PP->new->utf8->encode({
        cms => $request->{cms}, token => $request->{token},
        (defined($error) ? (error => $error) : (candidates => $devices)),
    }), '');
}

sub FHEMCMS_SatDiscoveryFail {
    my ($cms, $token, $error) = @_;
    my $job = $FHEMCMS_SAT_DISCOVERY_JOBS{$cms};
    return if (!$job || ($job->{token} // '') ne $token || ($job->{status} // '') ne 'running');
    $job->{status} = 'error';
    $job->{error} = $error;
    delete($job->{worker});
    Log3($cms, 2, "FHEMCMS ($cms): SAT>IP-Erkennung fehlgeschlagen: $error");
    return;
}

sub FHEMCMS_SatDiscoveryAbort {
    my ($argument) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($argument // '')) };
    return if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{cms})
        || ($request->{token} // '') !~ /\A[0-9a-f]{64}\z/);
    FHEMCMS_SatDiscoveryFail($request->{cms}, $request->{token}, 'SSDP-Suche hat das Zeitlimit ueberschritten');
    return;
}

sub FHEMCMS_SatDiscoveryDone {
    my ($encoded) = @_;
    my $result = eval { JSON::PP->new->utf8->decode(decode_base64($encoded // '')) };
    return if ($@ || ref($result) ne 'HASH' || !FHEMCMS_ValidName($result->{cms})
        || ($result->{token} // '') !~ /\A[0-9a-f]{64}\z/);
    my ($cms, $token) = @{$result}{qw(cms token)};
    my $job = $FHEMCMS_SAT_DISCOVERY_JOBS{$cms};
    return if (!$job || ($job->{token} // '') ne $token || ($job->{status} // '') ne 'running');
    delete($job->{worker});
    return FHEMCMS_SatDiscoveryFail($cms, $token, 'SSDP-Suche fehlgeschlagen')
        if (defined($result->{error}) || ref($result->{candidates}) ne 'ARRAY'
            || @{$result->{candidates}} > 64);
    $job->{queue} = $result->{candidates};
    FHEMCMS_SatDiscoveryNext($cms, $token);
    return;
}

sub FHEMCMS_SatDiscoveryNext {
    my ($cms, $token) = @_;
    my $job = $FHEMCMS_SAT_DISCOVERY_JOBS{$cms};
    return if (!$job || ($job->{token} // '') ne $token || ($job->{status} // '') ne 'running');
    if (!@{$job->{queue}}) {
        delete($job->{queue});
        $job->{status} = 'done';
        return;
    }
    my $candidate = shift(@{$job->{queue}});
    if (ref($candidate) ne 'HASH') {
        push(@{$job->{warnings}}, 'Ungueltige SSDP-Antwort');
        return FHEMCMS_SatDiscoveryNext($cms, $token);
    }
    my $error = FHEMCMS_SatDescriptionFetch($candidate->{location}, $candidate->{host}, sub {
        my ($device, $fetchError) = @_;
        my $current = $FHEMCMS_SAT_DISCOVERY_JOBS{$cms};
        return if (!$current || ($current->{token} // '') ne $token || ($current->{status} // '') ne 'running');
        if (defined($fetchError)) {
            push(@{$current->{warnings}}, 'Ein SAT>IP-Geraet konnte nicht geprueft werden: ' . $fetchError);
        } else {
            push(@{$current->{devices}}, $device);
        }
        FHEMCMS_SatDiscoveryNext($cms, $token);
    });
    if (defined($error)) {
        push(@{$job->{warnings}}, 'Ein SAT>IP-Geraet konnte nicht geprueft werden: ' . $error);
        FHEMCMS_SatDiscoveryNext($cms, $token);
    }
    return;
}

sub FHEMCMS_SatDiscoveryStart {
    my ($cms, $host) = @_;
    return 'Ungueltiges CMS-Device' if (!FHEMCMS_ValidName($cms)
        || ref($defs{$cms}) ne 'HASH' || ($defs{$cms}{TYPE} // '') ne 'FHEMCMS');
    return 'Nicht-blockierende HTTP-Verbindungen sind nicht verfuegbar' if (!defined(&HttpUtils_Connect));
    return 'SAT>IP-Erkennung ist mit globalem HTTP-Proxy nicht verfuegbar' if (($attr{global}{proxy} // '') ne '');
    for my $name (keys %FHEMCMS_SAT_DISCOVERY_JOBS) {
        my $old = $FHEMCMS_SAT_DISCOVERY_JOBS{$name};
        if (($old->{status} // '') eq 'running' && Time::HiRes::time() - $old->{started} > 210) {
            BlockingKill($old->{worker}) if ($old->{worker});
            FHEMCMS_SatDiscoveryFail($name, $old->{token}, 'SAT>IP-Erkennung hat das Zeitlimit ueberschritten');
        }
        next if (Time::HiRes::time() - $old->{started} <= 600);
        delete($FHEMCMS_SAT_DISCOVERY_JOBS{$name});
    }
    return 'SAT>IP-Erkennung laeuft bereits'
        if (ref($FHEMCMS_SAT_DISCOVERY_JOBS{$cms}) eq 'HASH'
            && ($FHEMCMS_SAT_DISCOVERY_JOBS{$cms}{status} // '') eq 'running');
    return 'Ungueltige private IPv4-Adresse'
        if (defined($host) && (!FHEMCMS_NetworkProbePrivateIp($host) || ref($host)));
    return 'Asynchrone SSDP-Suche ist nicht verfuegbar' if (!defined($host) && !defined(&BlockingCall));
    return 'Zu viele SAT>IP-Erkennungsauftraege'
        if (!exists($FHEMCMS_SAT_DISCOVERY_JOBS{$cms}) && keys(%FHEMCMS_SAT_DISCOVERY_JOBS) >= 16);
    my $token = sha256_hex(join("\0", $cms, $$, ++$FHEMCMS_SAT_DISCOVERY_SEQUENCE, Time::HiRes::time()));
    my $job = {token => $token, status => 'running', started => Time::HiRes::time(), devices => [], warnings => []};
    $FHEMCMS_SAT_DISCOVERY_JOBS{$cms} = $job;
    if (defined($host)) {
        $job->{queue} = [map { {host => $host, location => "http://$host:$_/description.xml"} } (80, 81)];
        FHEMCMS_SatDiscoveryNext($cms, $token);
        return undef;
    }
    my $argument = encode_base64(JSON::PP->new->utf8->encode({cms => $cms, token => $token}), '');
    my $worker = eval {
        BlockingCall('FHEMCMS_SatDiscoveryWorker', $argument,
            'FHEMCMS_SatDiscoveryDone', 5, 'FHEMCMS_SatDiscoveryAbort', $argument);
    };
    if ($@ || ref($worker) ne 'HASH' || !defined($worker->{pid}) || $worker->{pid} !~ /\A-?[0-9]+\z/) {
        FHEMCMS_SatDiscoveryFail($cms, $token, 'SSDP-Suche konnte nicht gestartet werden');
        return 'SSDP-Suche konnte nicht gestartet werden';
    }
    $job->{worker} = $worker if (($job->{status} // '') eq 'running');
    return undef;
}

sub FHEMCMS_SatDiscoveryEndpoint {
    my ($path) = @_;
    my ($rawPath) = defined($path) && !ref($path) ? split(/\?/, $path, 2) : ('');
    my ($method) = split(/\s+/, $FW_httpheader[0] // '');
    my $cms = $FW_webArgs{cms};
    my $operation = $FW_webArgs{op} // '';
    my $result;
    if ($rawPath ne '/fhemcms-sat-discover' || !FHEMCMS_ValidName($cms)
        || ref($defs{$cms}) ne 'HASH' || ($defs{$cms}{TYPE} // '') ne 'FHEMCMS'
        || !Authorized($FW_chash, 'cmd', 'get') || !Authorized($FW_chash, 'devicename', $cms)) {
        $result = {error => 'Zugriff verweigert oder ungueltiger SAT>IP-Pfad'};
    } elsif ($method eq 'POST' && $operation eq 'start') {
        my $expected = $defs{$FW_wname}{CSRFTOKEN};
        my $csrfDisabled = ($attr{$FW_wname}{csrfToken} // '') eq 'none';
        if (!Authorized($FW_chash, 'cmd', 'set') || (!$csrfDisabled
            && (!defined($expected) || $expected eq '' || ($FW_webArgs{fwcsrf} // '') ne $expected))) {
            $result = {error => 'POST mit gueltigem FHEMWEB-CSRF-Token und set-Berechtigung erforderlich'};
        } else {
            my $error = FHEMCMS_SatDiscoveryStart($cms, $FW_webArgs{host});
            $result = defined($error) ? {error => $error} : {status => $FHEMCMS_SAT_DISCOVERY_JOBS{$cms}{status}};
        }
    } elsif ($method eq 'GET' && $operation eq 'status') {
        my $job = $FHEMCMS_SAT_DISCOVERY_JOBS{$cms};
        if ($job && ($job->{status} // '') eq 'running'
            && Time::HiRes::time() - $job->{started} > 210) {
            BlockingKill($job->{worker}) if ($job->{worker});
            FHEMCMS_SatDiscoveryFail($cms, $job->{token}, 'SAT>IP-Erkennung hat das Zeitlimit ueberschritten');
        }
        $result = $job ? {map { $_ => $job->{$_} } grep { exists($job->{$_}) } qw(status devices warnings error)}
            : {status => 'idle', devices => [], warnings => []};
    } else {
        $result = {error => 'Ungueltige SAT>IP-Aktion'};
    }
    return ('application/json; charset=utf-8', JSON::PP->new->utf8->canonical->encode($result));
}

sub FHEMCMS_SatStreamSource {
    my ($name, $mode, $channel) = @_;
    $mode //= 'transcoded';
    return undef if (!FHEMCMS_ValidName($name) || ref($mode) || $mode !~ /\A(?:transcoded|original)\z/);
    my $device = $defs{$name};
    return undef if (ref($device) ne 'HASH' || ($device->{TYPE} // '') ne 'ENIGMA2');
    my $url = $device->{URL};
    return undef if (!defined($url) || ref($url) || length($url) > 1024
        || $url !~ m{\Ahttps?://(?:[^/@\x00-\x20\x7f]+@)?([A-Za-z0-9][A-Za-z0-9.-]{0,252})(?::[0-9]{1,5})?/\z}i);
    my $host = $1;

    my $reference;
    if (defined($channel) && $channel ne '') {
        if ($channel =~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/) {
            $reference = $channel;
        } else {
            return undef if ($channel !~ /\A[A-Za-z0-9_.+-]{1,32}\z/);
        # 1. Suche im internen Bouquet-Helper von 70_ENIGMA2.pm (tv und radio)
            my $bouquet = $device->{helper}{bouquet};
            if (ref($bouquet) eq 'HASH') {
                for my $type ('tv', 'radio') {
                    if (ref($bouquet->{$type}) eq 'HASH'
                        && ref($bouquet->{$type}{$channel}) eq 'HASH'
                        && defined($bouquet->{$type}{$channel}{sRef})) {
                        $reference = $bouquet->{$type}{$channel}{sRef};
                        last;
                    }
                }
            }
        }
    }

    return undef if (defined($channel) && $channel ne '' && !defined($reference));

    # Fallback auf den aktuell am Receiver laufenden Sender
    if (!defined($reference) || ref($reference)) {
        return undef if (ref($device->{READINGS}) ne 'HASH' || ref($device->{READINGS}{servicereference}) ne 'HASH');
        $reference = $device->{READINGS}{servicereference}{VAL};
    }

    return undef if (!defined($reference) || ref($reference)
        || $reference !~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/);
    # Der Transcoder (8002) liefert fuer Radiodienste (Typ 2/A) keine Daten.
    my $radio = (split(/:/, $reference))[2] =~ /\A(?:2|A)\z/i;
    return {host => $host, port => $mode eq 'original' || $radio ? 8001 : 8002, reference => $reference};
}

sub FHEMCMS_SatPat {
    my ($serviceId, $pmtPid) = @_;
    my $pat = pack('CCCnCCCnn', 0, 0xb0, 13, 1, 0xc1, 0, 0, $serviceId, 0xe000 | $pmtPid);
    return $pat . pack('N', FHEMCMS::SatPsi::crc32($pat));
}

# Die PMT-PID des ENIGMA2-Senders wird erst aus der PAT des Streams bekannt.
sub FHEMCMS_SatEnigmaProbe {
    my ($source, $selection) = @_;
    my @fields = split(/:/, $source->{reference});
    $source->{enigma} = 1;
    $source->{audioSelection} = $selection;
    $source->{probeChannel} = {serviceId => hex($fields[3]), decrypted => 1,
        kind => $fields[2] =~ /\A(?:2|A)\z/i ? 'radio' : 'tv'};
    return;
}

sub FHEMCMS_SatIPHttpSource {
    my ($host, $channel, $probe, $pcr, $export) = @_;
    return undef if (!FHEMCMS_NetworkProbePrivateIp($host) || ref($channel) ne 'HASH');
    for my $field (qw(src freq pol msys mtype sr kind serviceId pmt)) {
        return undef if (!defined($channel->{$field}) || ref($channel->{$field}));
    }
    return undef if ($channel->{src} !~ /\A[1-4]\z/
        || $channel->{freq} !~ /\A1[0-2][0-9]{3}(?:\.[0-9]{1,3})?\z/
        || $channel->{pol} !~ /\A[hv]\z/ || $channel->{msys} !~ /\A(?:dvbs|dvbs2)\z/
        || $channel->{mtype} !~ /\A(?:qpsk|8psk)\z/ || $channel->{sr} !~ /\A[1-9][0-9]{3,4}\z/
        || $channel->{kind} !~ /\A(?:tv|radio|data)\z/
        || $channel->{serviceId} !~ /\A[1-9][0-9]{0,4}\z/ || $channel->{serviceId} > 65535);
    my @fields = ('pmt');
    push(@fields, 'apid') if (exists($channel->{apid}) || !$channel->{encrypted} && $channel->{kind} ne 'data');
    push(@fields, 'vpid') if (exists($channel->{vpid}) || !$channel->{encrypted} && $channel->{kind} eq 'tv');
    return undef if ($channel->{kind} eq 'radio' && exists($channel->{vpid}));
    my %seen;
    for my $field (@fields) {
        my $pid = $channel->{$field};
        return undef if (!defined($pid) || ref($pid) || $pid !~ /\A[1-9][0-9]{0,3}\z/
            || $pid > 8190 || $seen{$pid}++);
    }
    return undef if (exists($channel->{fec}) && (!defined($channel->{fec}) || ref($channel->{fec})
        || $channel->{fec} !~ /\A(?:12|23|34|56|78|89|910)\z/));
    return undef if (defined($pcr) && (ref($pcr) || $pcr !~ /\A[1-9][0-9]{0,3}\z/ || $pcr > 8190));
    my @pids = (0, 17, $channel->{pmt});
    push(@pids, 18) if (!$probe && !$export);
    if (!$probe) {
        push(@pids, $channel->{vpid}) if ($channel->{kind} eq 'tv' && defined($channel->{vpid}));
        push(@pids, $channel->{apid}) if (defined($channel->{apid}));
        push(@pids, $pcr) if (defined($pcr) && !grep { $_ == $pcr } @pids);
    }
    my $reference = "?src=$channel->{src}&freq=$channel->{freq}&pol=$channel->{pol}&ro=0.35"
        . "&msys=$channel->{msys}&mtype=$channel->{mtype}&plts=off&sr=$channel->{sr}"
        . (exists($channel->{fec}) ? "&fec=$channel->{fec}" : '')
        . '&specinv=0&pids=' . join(',', @pids);
    my $pat = FHEMCMS_SatPat($channel->{serviceId}, $channel->{pmt});
    return {host => $host, port => 80, reference => $reference, pat => $pat, serviceId => $channel->{serviceId}};
}

sub FHEMCMS_SatDolbyPmt {
    my ($bytes, $channel) = @_;
    return FHEMCMS_SatAudioPmt($bytes, $channel, 'ac3');
}

sub FHEMCMS_SatAudioPmt {
    my ($bytes, $channel, $selection) = @_;
    my ($section, $error) = FHEMCMS::SatPsi::section($bytes);
    return (undef, $error) if (defined($error));
    return (undef, 'Ungueltige SAT>IP-PMT') if ($section->{table} != 2
        || $section->{extension} != $channel->{serviceId} || $section->{number} || $section->{last});
    my $body = $section->{body};
    return (undef, 'Ungueltige SAT>IP-PMT') if (length($body) < 4);
    my ($pcr, $programLength) = unpack('nn', substr($body, 0, 4));
    $pcr &= 0x1fff;
    $programLength &= 0x0fff;
    return (undef, 'Ungueltige SAT>IP-PMT') if (length($body) < 4 + $programLength);
    my $prefix = substr($body, 0, 4 + $programLength, '');
    my ($programDescriptors, $programError) = FHEMCMS::SatPsi::descriptors(substr($prefix, 4));
    return (undef, $programError) if (defined($programError));
    return (undef, 'Verschluesselte SAT>IP-PMT')
        if (!$channel->{decrypted} && grep { $_->[0] == 9 } @{$programDescriptors});
    my ($audio, $audioEntry, $videoEntry, $video);
    my @tracks;
    my %seen;
    while (length($body)) {
        return (undef, 'Ungueltige SAT>IP-PMT') if (length($body) < 5);
        my ($type, $pid, $size) = unpack('Cnn', substr($body, 0, 5));
        $pid &= 0x1fff;
        $size &= 0x0fff;
        return (undef, 'Ungueltige SAT>IP-PMT') if (!$pid || $pid == 8191 || length($body) < 5 + $size);
        my $entry = substr($body, 0, 5 + $size, '');
        my ($descriptors, $descriptorError) = FHEMCMS::SatPsi::descriptors(substr($entry, 5));
        return (undef, $descriptorError) if (defined($descriptorError));
        return (undef, 'Verschluesselte SAT>IP-PMT')
            if (!$channel->{decrypted} && grep { $_->[0] == 9 } @{$descriptors});
        return (undef, 'Doppelte SAT>IP-PMT-PID') if ($seen{$pid}++);
        if ($channel->{kind} eq 'tv' && ($type == 1 || $type == 2 || $type == 0x1b || $type == 0x24)
            && (defined($channel->{vpid}) ? $pid == $channel->{vpid} : !defined($videoEntry))) {
            $videoEntry = $entry;
            $video = $type == 0x1b ? 'h264' : $type == 0x24 ? 'hevc' : 'mpeg2';
        }
        my $codec = $type == 3 || $type == 4 ? 'mpeg'
            : $type == 0x0f || $type == 0x11 ? 'aac'
            : $type == 0x81 || ($type == 6 && grep { $_->[0] == 0x6a } @{$descriptors}) ? 'ac3'
            : $type == 0x87 || ($type == 6 && grep { $_->[0] == 0x7a } @{$descriptors}) ? 'eac3' : undef;
        next if (!defined($codec));
        my $language = '';
        for my $descriptor (@{$descriptors}) {
            next if ($descriptor->[0] != 0x0a);
            return (undef, 'Ungueltige SAT>IP-Sprachangabe') if (length($descriptor->[1]) % 4);
            my $candidate = substr($descriptor->[1], 0, 3);
            $language = $candidate if ($candidate =~ /\A[a-z]{3}\z/);
        }
        push(@tracks, {pid => $pid, codec => $codec, language => $language});
        return (undef, 'Zu viele SAT>IP-Tonspuren') if (@tracks > 128);
        if (!defined($audio) && (($selection // '') eq 'ac3' && $codec eq 'ac3'
            || defined($selection) && $selection =~ /\A[1-9][0-9]{0,3}\z/ && $selection == $pid)) {
            $audio = $pid;
            $audioEntry = $entry;
            # mpegts.js recognises ATSC Dolby stream types, not DVB private type 0x06.
            substr($audioEntry, 0, 1, "\x81") if ($codec eq 'ac3');
            substr($audioEntry, 0, 1, "\x87") if ($codec eq 'eac3');
        }
    }
    return (undef, 'SAT>IP-Videospur fehlt') if ($channel->{kind} eq 'tv' && !defined($videoEntry));
    return (undef, 'Ungueltige SAT>IP-PCR-PID') if (!$pcr || $pcr == 8191);
    return ({tracks => \@tracks, (!defined($channel->{vpid}) && $video ? (video => $video) : ())}, undef)
        if (($selection // '') eq 'tracks');
    return (undef, ($selection // '') eq 'ac3' ? 'SATIP_AC3_UNAVAILABLE' : 'SATIP_AUDIO_UNAVAILABLE')
        if (!defined($audio));
    my $payload = $prefix . ($videoEntry // '') . $audioEntry;
    my $length = length($payload) + 9;
    return (undef, 'Ungueltige SAT>IP-PMT') if ($length > 1021);
    my $replacement = substr($bytes, 0, 8);
    substr($replacement, 1, 2, pack('CC', 0xb0 | ($length >> 8), $length & 255));
    $replacement .= $payload;
    $replacement .= pack('N', FHEMCMS::SatPsi::crc32($replacement));
    return ({pid => $audio, pcr => $pcr, section => $replacement}, undef);
}

sub FHEMCMS_SatStreamPackets {
    my ($state, $bytes) = @_;
    $state->{tsBuffer} .= $bytes;
    if (!$state->{tsAligned}) {
        while (length($state->{tsBuffer}) >= 377) {
            if (substr($state->{tsBuffer}, 0, 1) eq "\x47"
                && substr($state->{tsBuffer}, 188, 1) eq "\x47"
                && substr($state->{tsBuffer}, 376, 1) eq "\x47") {
                $state->{tsAligned} = 1;
                last;
            }
            substr($state->{tsBuffer}, 0, 1, '');
        }
    }
    my $output = '';
    while ($state->{tsAligned} && length($state->{tsBuffer}) >= 188) {
        my $packet = substr($state->{tsBuffer}, 0, 188, '');
        return (undef, 'Ungueltige MPEG-TS-Synchronisation') if (substr($packet, 0, 1) ne "\x47");
        my $pid = unpack('n', substr($packet, 1, 2)) & 0x1fff;
        if ($pid == 18 && $state->{epgService}) {
            my ($sections, $error) = FHEMCMS::SatPsi::packets($state->{epgPsi} //= {}, $packet);
            if (!defined($error)) {
                for my $section (@{$sections}) {
                    next if (ord(substr($section, 0, 1)) != 0x4e);
                    my ($eit, $eitError) = FHEMCMS::SatPsi::eit($section, $state->{epgService});
                    if (defined($eitError)) { $error = $eitError; last; }
                    next if (!$eit);
                    if (!defined($state->{epgVersion}) || $state->{epgVersion} != $eit->{version}) {
                        $state->{epgEvents} = {};
                        $state->{epgVersion} = $eit->{version};
                    }
                    $state->{epgEvents}{$eit->{number}} = $eit->{events};
                    delete($state->{epgError});
                }
            }
            if (defined($error) && ($state->{epgError} // '') ne $error) {
                Log3($state->{cms}, 3, "FHEMCMS: SAT>IP-EPG: $error");
                $state->{epgError} = $error;
            }
            next;
        }
        if ($pid == 0) {
            my $counter = $state->{patCounter} // 0;
            $state->{patCounter} = ($counter + 1) & 15;
            $packet = pack('CCCC', 0x47, 0x40, 0, 0x10 | $counter)
                . "\0" . $state->{source}{pat};
            $packet .= "\xff" x (188 - length($packet));
        } elsif ($state->{dolbyPmt} && $pid == $state->{pmtPid}) {
            next if (!(ord(substr($packet, 1, 1)) & 0x40));
            my $remaining = "\0" . $state->{dolbyPmt};
            my $first = 1;
            while (length($remaining)) {
                my $payload = substr($remaining, 0, 184, '');
                my $counter = $state->{pmtCounter} // 0;
                $state->{pmtCounter} = ($counter + 1) & 15;
                $output .= pack('CCCC', 0x47, ($first ? 0x40 : 0) | ($pid >> 8),
                    $pid & 255, 0x10 | $counter) . $payload . ("\xff" x (184 - length($payload)));
                $first = 0;
            }
            next;
        }
        $output .= $packet;
    }
    return ($output, undef);
}

sub FHEMCMS_SatEpgLocalTimes {
    my ($event) = @_;
    for my $pair ([localStart => $event->{start}], [localEnd => $event->{start} + $event->{duration}]) {
        my @time = localtime($pair->[1]);
        $event->{$pair->[0]} = sprintf('%04d-%02d-%02d %02d:%02d',
            $time[5] + 1900, $time[4] + 1, @time[3, 2, 1]);
    }
}

sub FHEMCMS_SatEpgReadingText {
    my ($text, $description) = @_;
    if (!utf8::is_utf8($text)) {
        my $decoded = eval { Encode::decode('UTF-8', $text, Encode::FB_CROAK | Encode::LEAVE_SRC) };
        return undef if (!defined($decoded));
        $text = $decoded;
    }
    $text =~ s/\x{8a}/\n/g if ($description);
    return undef if ($description
        ? $text =~ /[\x{00}-\x{08}\x{0b}\x{0c}\x{0e}-\x{1f}\x{7f}-\x{9f}]/
        : $text =~ /[\x{00}-\x{1f}\x{7f}-\x{9f}]/);
    return $text;
}

sub FHEMCMS_SatEnigmaReference {
    my ($device, $channel) = @_;
    return undef if (ref($device) ne 'HASH');
    return $channel if (defined($channel) && !ref($channel)
        && $channel =~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/);
    if (defined($channel) && !ref($channel) && $channel =~ /\A[A-Za-z0-9_.+-]{1,32}\z/) {
        my $helper = ref($device->{helper}) eq 'HASH' ? $device->{helper} : {};
        my $bouquet = ref($helper->{bouquet}) eq 'HASH' ? $helper->{bouquet} : {};
        if (ref($bouquet) eq 'HASH') {
            for my $type ('tv', 'radio') {
                my $entry = ref($bouquet->{$type}) eq 'HASH' ? $bouquet->{$type}{$channel} : undef;
                return $entry->{sRef} if (ref($entry) eq 'HASH' && defined($entry->{sRef})
                    && !ref($entry->{sRef}) && $entry->{sRef} =~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/);
            }
        }
    }
    return undef if (defined($channel) && $channel ne '');
    my $reading = ref($device->{READINGS}) eq 'HASH' ? $device->{READINGS}{servicereference} : undef;
    my $reference = ref($reading) eq 'HASH' ? $reading->{VAL} : undef;
    return defined($reference) && !ref($reference) && $reference =~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/
        ? $reference : undef;
}

sub FHEMCMS_SatEnigmaText {
    my ($text, $fallback) = @_;
    return '' if (!defined($text) || ref($text));
    $text = FHEMCMS_SatEpgReadingText($text, 0);
    return '' if (!defined($text) || length($text) > 256);
    $text =~ s/<n\/a>//ig;
    $text =~ s/\A\s+|\s+\z//g;
    return '' if ($text eq '' || $text =~ /\A[.\-]+\z/ || $text =~ /\A[-=_.| ]{3,}\z/);
    return $text;
}

sub FHEMCMS_SatEnigmaFallbackChannels {
    my ($device, $kind) = @_;
    my $helper = ref($device) eq 'HASH' && ref($device->{helper}) eq 'HASH' ? $device->{helper} : {};
    my $bouquets = ref($helper->{bouquet}) eq 'HASH' ? $helper->{bouquet} : {};
    my $entries = ref($bouquets) eq 'HASH' ? $bouquets->{$kind} : undef;
    return [] if (ref($entries) ne 'HASH');
    my (@channels, %seen);
    my $append;
    $append = sub {
        my ($items, $bouquetName, $depth) = @_;
        return if (ref($items) ne 'HASH' || $depth > 3 || @channels >= 5000);
        for my $key (sort keys %{$items}) {
            my $entry = $items->{$key};
            next if (ref($entry) ne 'HASH');
            my $reference = $entry->{sRef} // $entry->{id};
            if (defined($reference) && !ref($reference)
                && $reference =~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/) {
                my $name = FHEMCMS_SatEnigmaText($entry->{name} // $entry->{servicename} // $key);
                my $group = FHEMCMS_SatEnigmaText($entry->{bouquet} // $entry->{servicename} // $bouquetName);
                next if (!$name || $seen{$reference}++);
                push(@channels, {id => $reference, name => $name, bouquet => $group, kind => $kind});
            } else {
                my $label = FHEMCMS_SatEnigmaText($entry->{servicename} // $entry->{name} // $key);
                $append->($entry, $label || $bouquetName, $depth + 1);
            }
        }
    };
    $append->($entries, '', 0);
    return \@channels;
}

sub FHEMCMS_SatEnigmaParseChannels {
    my ($json, $kind) = @_;
    return [] if (ref($json) ne 'HASH' || ref($json->{services}) ne 'ARRAY'
        || @{$json->{services}} > 512 || $kind !~ /\A(?:tv|radio)\z/);
    my (@channels, %seen);
    for my $service (@{$json->{services}}) {
        next if (ref($service) ne 'HASH' || ref($service->{subservices}) ne 'ARRAY');
        my $bouquet = FHEMCMS_SatEnigmaText($service->{servicename});
        for my $subservice (@{$service->{subservices}}) {
            last if (@channels >= 5000);
            next if (ref($subservice) ne 'HASH');
            my $id = $subservice->{servicereference};
            next if (!defined($id) || ref($id) || $id !~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/);
            # Flag 64 kennzeichnet Marker/Zwischenueberschriften im Bouquet.
            my $flags = (split(/:/, $id))[1];
            next if ($flags =~ /\A[0-9]+\z/ && ($flags & 64));
            my $name = FHEMCMS_SatEnigmaText($subservice->{servicename});
            next if (!$name || $seen{"$bouquet\0$id"}++);
            push(@channels, {id => $id, name => $name, bouquet => $bouquet, kind => $kind});
        }
    }
    return \@channels;
}

sub FHEMCMS_SatEnigmaReceivable {
    my ($radio, $tv) = @_;
    my %satellite;
    $satellite{uc((split(/:/, $_->{id}))[6])}++ for (@{$tv});
    return $radio if (!%satellite);
    my $rank = sub { return $satellite{uc((split(/:/, $_[0]{id}))[6])} // 0 };
    my %best;
    for my $channel (@{$radio}) {
        next if (!$rank->($channel));
        my $key = lc($channel->{name});
        $best{$key} = $channel if (!$best{$key} || $rank->($channel) > $rank->($best{$key}));
    }
    return [map { $best{$_} } sort keys %best];
}

sub FHEMCMS_SatEnigmaFinishChannels {
    my ($name, $generation, $kind, $json) = @_;
    my $entry = $FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE{$name};
    return if (!$entry || ($entry->{generation} // '') ne $generation);
    $entry->{results}{$kind} = FHEMCMS_SatEnigmaParseChannels($json, $kind);
    $entry->{done}{$kind} = 1;
    return if (!$entry->{done}{tv} || !$entry->{done}{radio});
    my (@channels, %seen);
    for my $type ('tv', 'radio') {
        my $items = $entry->{results}{$type};
        if (!@{$items}) {
            $items = FHEMCMS_SatEnigmaFallbackChannels($defs{$name}, $type);
        }
        $items = FHEMCMS_SatEnigmaReceivable($items, \@channels)
            if ($type eq 'radio' && @{$items} && $items->[0]{bouquet} eq 'Alle Radiosender');
        for my $channel (@{$items}) {
            next if ($seen{join("\0", @{$channel}{qw(kind bouquet id)})}++);
            push(@channels, $channel);
        }
    }
    splice(@channels, 5000) if (@channels > 5000);
    $entry->{channels} = \@channels;
    $entry->{status} = 'done';
    $entry->{expires} = time() + 300;
}

sub FHEMCMS_SatEnigmaOpenWebifBase {
    my ($device) = @_;
    return undef if (ref($device) ne 'HASH');
    my $url = $device->{URL};
    return undef if (!defined($url) || ref($url) || length($url) > 1024
        || $url !~ m{\Ahttps?://(?:[^/@\x00-\x20\x7f]+@)?[A-Za-z0-9][A-Za-z0-9.-]{0,252}(?::[0-9]{1,5})?/\z}i);
    return $url;
}

sub FHEMCMS_SatEnigmaXml {
    my ($data) = @_;
    return undef if (!defined($data) || ref($data) || length($data) > 1500000);
    if (!utf8::is_utf8($data)) {
        $data = eval { Encode::decode('UTF-8', $data, Encode::FB_CROAK | Encode::LEAVE_SRC) };
    }
    return $data;
}

sub FHEMCMS_SatEnigmaXmlFields {
    my ($xml) = @_;
    my %entity = (amp => '&', lt => '<', gt => '>', quot => '"', apos => "'");
    my %fields;
    while ($xml =~ m{<(e2[a-z]+)>([^<]*)</\1>}g) {
        my ($tag, $value) = ($1, $2);
        $value =~ s{&(?:#x([0-9A-Fa-f]{1,5})|#([0-9]{1,6})|(amp|lt|gt|quot|apos));}
            {defined($3) ? $entity{$3} : chr(defined($1) ? hex($1) : $2)}ge;
        # DVB-Steuerzeichen fuer Hervorhebungen
        $value =~ tr/\x{86}\x{87}//d;
        $fields{$tag} = $value if (!exists($fields{$tag}));
    }
    return \%fields;
}

sub FHEMCMS_SatEnigmaXmlServices {
    my ($xml) = @_;
    my @services;
    while ($xml =~ m{<e2service>(.*?)</e2service>}sg) {
        my $fields = FHEMCMS_SatEnigmaXmlFields($1);
        push(@services, {servicereference => $fields->{e2servicereference},
            servicename => $fields->{e2servicename}});
        last if (@services >= 5000);
    }
    return \@services;
}

sub FHEMCMS_SatEnigmaXmlBouquets {
    my ($xml) = @_;
    my @bouquets;
    while ($xml =~ m{<e2bouquet>(.*?)</e2bouquet>}sg) {
        my $bouquet = $1;
        my ($head) = split(/<e2servicelist>/, $bouquet, 2);
        push(@bouquets, {servicename => FHEMCMS_SatEnigmaXmlFields($head // '')->{e2servicename},
            subservices => FHEMCMS_SatEnigmaXmlServices($bouquet)});
        last if (@bouquets >= 512);
    }
    return {services => \@bouquets};
}

sub FHEMCMS_SatEnigmaXmlEvents {
    my ($xml) = @_;
    my @events;
    while ($xml =~ m{<e2event>(.*?)</e2event>}sg) {
        my $fields = FHEMCMS_SatEnigmaXmlFields($1);
        push(@events, {begin_timestamp => $fields->{e2eventstart},
            duration_sec => $fields->{e2eventduration}, title => $fields->{e2eventtitle},
            shortdesc => $fields->{e2eventdescription},
            longdesc => $fields->{e2eventdescriptionextended}});
        last if (@events >= 1000);
    }
    return {events => \@events};
}

sub FHEMCMS_SatEnigmaGet {
    my ($url, $callback) = @_;
    HttpUtils_NonblockingGet({
        url => $url, timeout => 8, hideurl => 1, ignoreredirects => 1,
        callback => sub {
            my ($param, $error, $data) = @_;
            $callback->(!$error && ($param->{code} // 0) == 200
                ? FHEMCMS_SatEnigmaXml($data) : undef);
        },
    });
}

# Radio-Bouquets liefert OpenWebif nicht rekursiv: erst die Liste, dann jedes Bouquet.
sub FHEMCMS_SatEnigmaRequestRadio {
    my ($name, $url, $generation) = @_;
    my $query = sub {
        my ($reference) = @_;
        $reference =~ s/([^A-Za-z0-9_.~-])/sprintf('%%%02X', ord($1))/ge;
        return $url . 'web/getservices?sRef=' . $reference;
    };
    my $finish = sub {
        FHEMCMS_SatEnigmaFinishChannels($name, $generation, 'radio', {services => $_[0]});
    };
    FHEMCMS_SatEnigmaGet($query->('1:7:2:0:0:0:0:0:0:0:FROM BOUQUET "bouquets.radio" ORDER BY bouquet'), sub {
        my ($xml) = @_;
        my @bouquets = grep { ($_->{servicereference} // '') =~ /\A1:7:[\x20-\x7e]{1,256}\z/ }
            @{FHEMCMS_SatEnigmaXmlServices($xml // '')};
        splice(@bouquets, 32) if (@bouquets > 32);
        return $finish->([]) if (!defined($xml));
        # Ohne befuelltes Radio-Bouquet alle Radiodienste des Receivers anbieten.
        my $all = sub {
            FHEMCMS_SatEnigmaGet($query->('1:7:2:0:0:0:0:0:0:0:(type == 2) || (type == 10) ORDER BY name'), sub {
                # Dienste ohne Namen erscheinen als "10847V SID 0x7599".
                my @services = grep { ($_->{servicename} // '') !~ /\A\d+[HVLR] SID 0x/i }
                    @{FHEMCMS_SatEnigmaXmlServices($_[0] // '')};
                $finish->([{servicename => 'Alle Radiosender', subservices => \@services}]);
            });
        };
        return $all->() if (!@bouquets);
        my $open = @bouquets;
        for my $bouquet (@bouquets) {
            FHEMCMS_SatEnigmaGet($query->($bouquet->{servicereference}), sub {
                $bouquet->{subservices} = FHEMCMS_SatEnigmaXmlServices($_[0] // '');
                return if (--$open);
                return $finish->(\@bouquets)
                    if (@{FHEMCMS_SatEnigmaParseChannels({services => \@bouquets}, 'radio')});
                $all->();
            });
        }
    });
}

sub FHEMCMS_SatEnigmaRequestChannels {
    my ($name) = @_;
    my $device = $defs{$name};
    return if (ref($device) ne 'HASH' || ($device->{TYPE} // '') ne 'ENIGMA2');
    my $generation = join('-', time(), rand(), $$);
    my $entry = {generation => $generation, status => 'pending', started => time(),
        results => {}, done => {}};
    $FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE{$name} = $entry;
    my $url = FHEMCMS_SatEnigmaOpenWebifBase($device);
    if (!$url || !defined(&HttpUtils_NonblockingGet)) {
        FHEMCMS_SatEnigmaFinishChannels($name, $generation, 'tv', undef);
        FHEMCMS_SatEnigmaFinishChannels($name, $generation, 'radio', undef);
        return;
    }
    FHEMCMS_SatEnigmaGet($url . 'web/getallservices', sub {
        my ($xml) = @_;
        FHEMCMS_SatEnigmaFinishChannels($name, $generation, 'tv',
            defined($xml) ? FHEMCMS_SatEnigmaXmlBouquets($xml) : undef);
    });
    FHEMCMS_SatEnigmaRequestRadio($name, $url, $generation);
}

sub FHEMCMS_SatEnigmaChannelsEndpoint {
    my ($path) = @_;
    my ($rawPath) = defined($path) && !ref($path) ? split(/\?/, $path, 2) : ('');
    my ($cms, $widgetId) = $rawPath =~ m{\A/fhemcms-sat-enigma-channels/([A-Za-z0-9_.-]{1,128})/([A-Za-z0-9_-]{1,64})\z};
    my ($method) = split(/\s+/, $FW_httpheader[0] // '');
    my $reject = sub {
        my $body = 'Senderliste nicht verfuegbar';
        my $headers = $FW_headerlines // '';
        my $response = "HTTP/1.1 404 Not Found\r\n${headers}Content-Type: text/plain; charset=utf-8\r\n"
            . 'Content-Length: ' . length($body) . "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n$body";
        TcpServer_Close($FW_chash, 1, 1)
            if (!FW_addToWritebuffer($FW_chash, $response, 'FHEMCMS_SatRejectDone', 0, 1));
        return (undef, undef);
    };
    return $reject->() if (!defined($cms) || $method ne 'GET' || !FHEMCMS_ValidName($cms)
        || !Authorized($FW_chash, 'cmd', 'get') || !Authorized($FW_chash, 'devicename', $cms)
        || !$defs{$cms} || ($defs{$cms}{TYPE} // '') ne 'FHEMCMS'
        || ($attr{global}{proxy} // '') ne '');
    my ($dirError, $dir) = FHEMCMS_CreateDataDir($cms, 1);
    return $reject->() if (defined($dirError));
    my ($config, $configError) = FHEMCMS_ReadVersion5State($dir, 1);
    return $reject->() if (defined($configError) || ref($config->{live}{pages}) ne 'ARRAY');
    my ($widget) = grep { $_->{id} eq $widgetId && $_->{type} eq 'sat-receiver'
        && ($_->{sourceType} // 'enigma2') ne 'satip' }
        map { @{$_->{widgets}} } @{$config->{live}{pages}};
    return $reject->() if (!$widget || !FHEMCMS_ValidName($widget->{device})
        || !Authorized($FW_chash, 'devicename', $widget->{device})
        || ref($defs{$widget->{device}}) ne 'HASH'
        || ($defs{$widget->{device}}{TYPE} // '') ne 'ENIGMA2');
    my $name = $widget->{device};
    my $entry = $FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE{$name};
    if (!$entry || ($entry->{status} // '') ne 'pending' && ($entry->{expires} // 0) <= time()
        || ($entry->{status} // '') eq 'pending' && time() - ($entry->{started} // 0) > 12) {
        FHEMCMS_SatEnigmaRequestChannels($name);
        $entry = $FHEMCMS_SAT_ENIGMA_CHANNEL_CACHE{$name};
    }
    my $result = $entry && ($entry->{status} // '') eq 'done'
        ? {status => 'done', channels => $entry->{channels} || []}
        : {status => 'pending'};
    return ('application/json; charset=utf-8', JSON::PP->new->ascii->encode($result));
}

sub FHEMCMS_SatEnigmaEvent {
    my ($raw) = @_;
    return undef if (ref($raw) ne 'HASH');
    my $start = $raw->{begin_timestamp};
    my $duration = $raw->{duration_sec};
    return undef if (!defined($start) || ref($start) || $start !~ /\A[0-9]{1,10}\z/
        || !defined($duration) || ref($duration) || $duration !~ /\A[1-9][0-9]{0,5}\z/
        || $duration > 359999);
    my $title = FHEMCMS_SatEpgReadingText($raw->{title} // '', 0);
    return undef if (!defined($title) || !length($title) || length($title) > 256);
    my $event = {title => $title, start => 0 + $start, duration => 0 + $duration};
    for my $field ([description => 'shortdesc'], [extendedDescription => 'longdesc']) {
        my $value = $raw->{$field->[1]};
        next if (!defined($value) || ref($value) || $value eq '');
        $value = FHEMCMS_SatEpgReadingText($value, 1);
        return undef if (!defined($value) || length($value) > 4096);
        $event->{$field->[0]} = $value;
    }
    FHEMCMS_SatEpgLocalTimes($event);
    return $event;
}

sub FHEMCMS_SatEnigmaFinishEpg {
    my ($name, $reference, $generation, $json) = @_;
    my $key = "$name|$reference";
    my $entry = $FHEMCMS_SAT_ENIGMA_EPG_CACHE{$key};
    return if (!$entry || ($entry->{generation} // '') ne $generation);
    my @events;
    if (ref($json) eq 'HASH' && ref($json->{events}) eq 'ARRAY' && @{$json->{events}} <= 1000) {
        @events = sort { $a->{start} <=> $b->{start} }
            grep { defined($_) } map { FHEMCMS_SatEnigmaEvent($_) } @{$json->{events}};
    }
    $entry->{events} = \@events;
    $entry->{status} = 'done';
    $entry->{expires} = time() + 30;
}

sub FHEMCMS_SatEnigmaRequestEpg {
    my ($name, $reference) = @_;
    my $device = $defs{$name};
    return if (ref($device) ne 'HASH' || ($device->{TYPE} // '') ne 'ENIGMA2');
    my $url = FHEMCMS_SatEnigmaOpenWebifBase($device);
    return if (!$url || !defined(&HttpUtils_NonblockingGet));
    my $encoded = $reference;
    $encoded =~ s/([^A-Za-z0-9_.~-])/sprintf('%%%02X', ord($1))/ge;
    my $key = "$name|$reference";
    for my $cachedKey (keys %FHEMCMS_SAT_ENIGMA_EPG_CACHE) {
        my $cached = $FHEMCMS_SAT_ENIGMA_EPG_CACHE{$cachedKey};
        delete($FHEMCMS_SAT_ENIGMA_EPG_CACHE{$cachedKey})
            if (index($cachedKey, "$name|") == 0 && ($cached->{expires} // 0) <= time()
                && ($cached->{status} // '') ne 'pending');
    }
    my @deviceKeys = grep { index($_, "$name|") == 0 } keys %FHEMCMS_SAT_ENIGMA_EPG_CACHE;
    if (@deviceKeys >= 256 && !exists($FHEMCMS_SAT_ENIGMA_EPG_CACHE{$key})) {
        @deviceKeys = sort {
            ($FHEMCMS_SAT_ENIGMA_EPG_CACHE{$a}{expires} // $FHEMCMS_SAT_ENIGMA_EPG_CACHE{$a}{started} // 0)
                <=> ($FHEMCMS_SAT_ENIGMA_EPG_CACHE{$b}{expires} // $FHEMCMS_SAT_ENIGMA_EPG_CACHE{$b}{started} // 0)
        } @deviceKeys;
        delete($FHEMCMS_SAT_ENIGMA_EPG_CACHE{shift(@deviceKeys)});
    }
    my $generation = join('-', time(), rand(), $$);
    $FHEMCMS_SAT_ENIGMA_EPG_CACHE{$key} = {generation => $generation, status => 'pending', started => time()};
    FHEMCMS_SatEnigmaGet($url . 'web/epgservice?sRef=' . $encoded, sub {
        my ($xml) = @_;
        FHEMCMS_SatEnigmaFinishEpg($name, $reference, $generation,
            defined($xml) ? FHEMCMS_SatEnigmaXmlEvents($xml) : undef);
    });
}

sub FHEMCMS_SatEnigmaEpgResult {
    my ($name, $reference) = @_;
    my $key = "$name|$reference";
    my $entry = $FHEMCMS_SAT_ENIGMA_EPG_CACHE{$key};
    if (!$entry || ($entry->{status} // '') ne 'pending' && ($entry->{expires} // 0) <= time()
        || ($entry->{status} // '') eq 'pending' && time() - ($entry->{started} // 0) > 10) {
        FHEMCMS_SatEnigmaRequestEpg($name, $reference);
        $entry = $FHEMCMS_SAT_ENIGMA_EPG_CACHE{$key};
    }
    return {status => 'unavailable'} if (!$entry);
    return {status => 'pending'} if ($entry && ($entry->{status} // '') eq 'pending');
    my $now = time();
    my ($current) = grep { $_->{start} <= $now && $_->{start} + $_->{duration} > $now }
        @{$entry->{events} || []};
    my ($next) = grep { $_->{start} > $now } @{$entry->{events} || []};
    return {status => $current || $next ? 'done' : 'unavailable',
        (defined($current) ? (current => {%{$current}}) : ()),
        (defined($next) ? (next => {%{$next}}) : ())};
}

sub FHEMCMS_SatStreamEndpoint {
    my ($path) = @_;
    my ($rawPath, $query) = defined($path) && !ref($path) ? split(/\?/, $path, 2) : ('', '');
    my @channelArgs = grep { /\Achannel(?:=|\z)/ } split(/&/, $query // '');
    my ($channel, $invalidChannel);
    if (@channelArgs == 1) {
        ($channel) = $channelArgs[0] =~ /\Achannel=([^&]{1,256})\z/;
        $invalidChannel = 1 if (!defined($channel));
        if (defined($channel)) {
            $channel =~ tr/+/ /;
            $invalidChannel = 1 if ($channel =~ /%(?![0-9A-Fa-f]{2})/);
            $channel =~ s/%([0-9A-Fa-f]{2})/chr(hex($1))/ge;
        }
    }
    my @epgArgs = grep { /\Aepg(?:=|\z)/ } split(/&/, $query // '');
    my $epg = @epgArgs == 1 && $epgArgs[0] eq 'epg=now';
    my @audioArgs = grep { /\Aaudio(?:=|\z)/ } split(/&/, $query // '');
    my ($audio) = @audioArgs == 1 ? $audioArgs[0] =~ /\Aaudio=(standard|ac3|tracks|[1-9][0-9]{0,3})\z/ : ();
    my ($cms, $widgetId) = $rawPath =~ m{\A/fhemcms-sat-stream/([A-Za-z0-9_.-]{1,128})/([A-Za-z0-9_-]{1,64})\z};
    my ($method) = split(/\s+/, $FW_httpheader[0] // '');
    my $reject = sub {
        my $body = 'Stream nicht verfuegbar';
        my $headers = $FW_headerlines // '';
        my $response = "HTTP/1.1 404 Not Found\r\n${headers}Content-Type: text/plain; charset=utf-8\r\n"
            . 'Content-Length: ' . length($body) . "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n$body";
        TcpServer_Close($FW_chash, 1, 1)
            if (!FW_addToWritebuffer($FW_chash, $response, 'FHEMCMS_SatRejectDone', 0, 1));
        return (undef, undef);
    };
    return $reject->() if (!defined($cms) || $method ne 'GET' || !FHEMCMS_ValidName($cms)
        || !Authorized($FW_chash, 'cmd', 'get') || !Authorized($FW_chash, 'devicename', $cms)
        || !$defs{$cms} || ($defs{$cms}{TYPE} // '') ne 'FHEMCMS'
        || (!$epg && keys(%FHEMCMS_SAT_STREAMS) >= 2) || ($attr{global}{proxy} // '') ne '');
    return $reject->() if (@channelArgs > 1 || $invalidChannel
        || @epgArgs && (!$epg || @audioArgs));
    return $reject->() if (@audioArgs && (!defined($audio) || @audioArgs > 1
        || $audio =~ /\A[0-9]+\z/ && $audio > 8190));
    my ($dirError, $dir) = FHEMCMS_CreateDataDir($cms, 1);
    return $reject->() if (defined($dirError));
    my ($config, $configError) = FHEMCMS_ReadVersion5State($dir, 1);
    return $reject->() if (defined($configError) || ref($config->{live}{pages}) ne 'ARRAY');
    my ($widget) = grep { $_->{id} eq $widgetId && $_->{type} eq 'sat-receiver' }
        map { @{$_->{widgets}} } @{$config->{live}{pages}};
    my $satip = $widget && ($widget->{sourceType} // 'enigma2') eq 'satip';
    my $source;
    if ($satip) {
        my ($live, $channels, $error) = FHEMCMS_SatLiveChannels($cms, $widgetId);
        if (defined($error) || !defined($channel)
            || $channel !~ /\A(?:0|[1-9][0-9]{0,4})\z/ || $channel >= @{$channels}) {
            Log3($cms, 3, 'FHEMCMS: SAT>IP-Sender nicht verfuegbar: ' . ($error // 'ungueltige Auswahl'));
            return $reject->();
        }
        if ($channels->[$channel]{encrypted} || ($channels->[$channel]{kind} // '') eq 'data') {
            Log3($cms, 3, 'FHEMCMS: Verschluesselter Sender oder Datendienst kann nicht wiedergegeben werden');
            return $reject->();
        }
        if ($epg) {
            my ($stream) = grep { $_->{cms} eq $cms && ($_->{widgetId} // '') eq $widgetId
                && ($_->{channelId} // '') eq $channel && ($_->{scanRef} // '') eq $live->{satipScan}
                && $_->{source}{host} eq $live->{satipHost} && $_->{epgService} }
                sort { $b->{id} <=> $a->{id} } values %FHEMCMS_SAT_STREAMS;
            my $now = time();
            my @events = $stream ? sort { $a->{start} <=> $b->{start} }
                map { @{$_} } values %{$stream->{epgEvents} || {}} : ();
            my ($current) = grep { $_->{start} <= $now && $_->{start} + $_->{duration} > $now } @events;
            my ($next) = grep { $_->{start} > $now } @events;
            my $result = !$stream ? {status => 'unavailable'}
                : $stream->{epgError} ? {status => 'error', error => $stream->{epgError}}
                : {status => $current || $next ? 'done' : time() - $stream->{epgStarted} < 15 ? 'pending' : 'unavailable',
                    (defined($current) ? (current => $current) : ()), (defined($next) ? (next => $next) : ())};
            for my $event (grep { defined($_) } ($current, $next)) {
                FHEMCMS_SatEpgLocalTimes($event);
            }
            return ('application/json; charset=utf-8', JSON::PP->new->ascii->encode($result));
        }
        my $selection = $audio // $live->{satipAudio} // 'standard';
        my $probe = $selection ne 'standard';
        $source = FHEMCMS_SatIPHttpSource($live->{satipHost}, $channels->[$channel], $probe);
        $source->{probeChannel} = $channels->[$channel] if ($source && $probe);
        $source->{audioSelection} = $selection if ($source && $probe);
        Log3($cms, 3, 'FHEMCMS: Ungueltige SAT>IP-Transponderdaten') if (!$source);
    } else {
        return $reject->() if (!$widget || !Authorized($FW_chash, 'devicename', $widget->{device}));
        if ($epg) {
            my $device = $defs{$widget->{device}};
            return $reject->() if (defined($channel) && $channel ne ''
                && !FHEMCMS_SatEnigmaReference($device, $channel));
            if (defined($channel) && $channel ne '') {
                my $reference = FHEMCMS_SatEnigmaReference($device, $channel);
                my $result = FHEMCMS_SatEnigmaEpgResult($widget->{device}, $reference);
                return ('application/json; charset=utf-8', JSON::PP->new->ascii->encode($result))
                    if ($result->{status} eq 'pending' || $result->{status} eq 'done'
                        || $reference ne (FHEMCMS_SatEnigmaReference($device) // ''));
            }
            my %events;
            for my $pair ([current => ''], [next => '_next']) {
                my ($key, $suffix) = @{$pair};
                my $name = $widget->{device};
                my $title = ReadingsVal($name, "eventtitle$suffix", '');
                next if (!defined($title) || ref($title) || $title eq '' || $title eq '-');
                $title = FHEMCMS_SatEpgReadingText($title, 0);
                if (!defined($title) || length($title) > 256) {
                    Log3($cms, 3, "FHEMCMS: Ungueltiger ENIGMA2-EPG-Titel in eventtitle$suffix");
                    return ('application/json; charset=utf-8', JSON::PP->new->ascii->encode({
                        status => 'error', error => 'ENIGMA2-Sendungstitel ist ungueltig.'}));
                }
                my $event = {title => $title};
                for my $field (['description', 'eventdescription'], ['extendedDescription', 'eventdescriptionextended']) {
                    my $value = ReadingsVal($name, "$field->[1]$suffix", '');
                    next if (!defined($value) || ref($value) || $value eq '-');
                    $value = FHEMCMS_SatEpgReadingText($value, 1);
                    if (!defined($value) || length($value) > 4096) {
                        Log3($cms, 3, "FHEMCMS: Ungueltige ENIGMA2-EPG-Beschreibung in $field->[1]$suffix");
                        return ('application/json; charset=utf-8', JSON::PP->new->ascii->encode({
                            status => 'error', error => 'ENIGMA2-Sendungsbeschreibung ist ungueltig.'}));
                    }
                    $event->{$field->[0]} = $value;
                }
                my $start = ReadingsVal($name, "eventstart$suffix", '');
                my $duration = ReadingsVal($name, "eventduration$suffix", '');
                if ($start =~ /\A[0-9]{1,10}\z/ && $duration =~ /\A[1-9][0-9]{0,5}\z/ && $duration <= 359999) {
                    $event->{start} = 0 + $start;
                    $event->{duration} = 0 + $duration;
                    FHEMCMS_SatEpgLocalTimes($event);
                }
                $events{$key} = $event;
            }
            return ('application/json; charset=utf-8', JSON::PP->new->ascii->encode({
                status => keys(%events) ? 'done' : 'unavailable', %events}));
        }
        return $reject->() if (@epgArgs);
        # Eine Tonspurwahl braucht den Originalstream; "standard" erzwingt den Transcoder.
        my $mode = !defined($audio) ? $widget->{streamMode}
            : $audio eq 'standard' ? 'transcoded' : 'original';
        $source = FHEMCMS_SatStreamSource($widget->{device}, $mode, $channel);
        FHEMCMS_SatEnigmaProbe($source, $audio)
            if ($source && defined($audio) && $audio ne 'standard');
    }
    return $reject->() if (!$source || (!$satip && !defined(&BlockingCall)));

    my $id = ++$FHEMCMS_SAT_STREAM_SEQUENCE;
    my $state = {id => $id, cms => $cms, source => $source, client => $FW_chash,
        headers => $FW_headerlines // '', last => Time::HiRes::time()};
    if ($satip) {
        $state->{widgetId} = $widgetId;
        $state->{channelId} = $channel;
        $state->{scanRef} = $widget->{satipScan};
        if (!$source->{probeChannel}) {
            $state->{epgService} = $source->{serviceId};
            $state->{epgStarted} = time();
        }
    }
    $state->{tsBuffer} = '' if ($satip);
    $state->{probeLimit} = 4194304 if ($source->{enigma});
    if ($source->{probeChannel}) {
        $state->{probeStarted} = Time::HiRes::time();
        $state->{probeBuffer} = '';
        $state->{probePsi} = {};
        $state->{probeBytes} = 0;
    }
    $FHEMCMS_SAT_STREAMS{$id} = $state;
    $FW_chash->{inform} = {type => 'sat-stream', devices => {}};
    $FW_chash->{'.fhemcmsSatId'} = $id;
    if ($satip) {
        FHEMCMS_SatResolved("$id|$source->{host}");
        InternalTimer(Time::HiRes::time() + 1, 'FHEMCMS_SatStreamCheck', $state, 0)
            if ($FHEMCMS_SAT_STREAMS{$id});
        return (undef, undef);
    }
    my $worker = BlockingCall('FHEMCMS_SatResolve', "$id|$source->{host}",
        'FHEMCMS_SatResolved', 5, 'FHEMCMS_SatResolveAborted', $id);
    if (!$worker) {
        FHEMCMS_SatStreamClose($id);
        return (undef, undef);
    }
    $state->{worker} = $worker if ($FHEMCMS_SAT_STREAMS{$id});
    InternalTimer(Time::HiRes::time() + 1, 'FHEMCMS_SatStreamCheck', $state, 0)
        if ($FHEMCMS_SAT_STREAMS{$id});
    return (undef, undef);
}

sub FHEMCMS_SatRejectDone {
    my ($client) = @_;
    TcpServer_Close($client, 1, 1) if (defined($client->{FD}));
}

sub FHEMCMS_SatResolve {
    my ($argument) = @_;
    my ($id, $host) = split(/\|/, $argument // '', 2);
    return '' if (!defined($id) || $id !~ /\A[0-9]+\z/ || !defined($host)
        || $host !~ /\A[A-Za-z0-9][A-Za-z0-9.-]{0,252}\z/);
    my $address = inet_aton($host);
    return "$id|" . (defined($address) ? inet_ntoa($address) : '');
}

sub FHEMCMS_SatResolved {
    my ($result) = @_;
    my ($id, $ip) = split(/\|/, $result // '', 2);
    return if (!defined($id) || $id !~ /\A[0-9]+\z/ || !$FHEMCMS_SAT_STREAMS{$id});
    my $state = $FHEMCMS_SAT_STREAMS{$id};
    delete($state->{worker});
    return FHEMCMS_SatStreamClose($id) if (!defined($ip)
        || $ip !~ /\A(?:[0-9]{1,3}\.){3}[0-9]{1,3}\z/ || grep { $_ > 255 } split(/\./, $ip));
    my $source = $state->{source};
    my $upstream = {url => "http://$ip:$source->{port}/$source->{reference}", hideurl => 1,
        timeout => 5, noConn2 => 1, satId => $id, callback => \&FHEMCMS_SatConnected};
    $state->{upstream} = $upstream;
    my $error = HttpUtils_Connect($upstream);
    FHEMCMS_SatStreamClose($id) if (defined($error) && $error ne '');
}

sub FHEMCMS_SatResolveAborted {
    my ($id) = @_;
    delete($FHEMCMS_SAT_STREAMS{$id}{worker}) if ($FHEMCMS_SAT_STREAMS{$id});
    FHEMCMS_SatStreamClose($id);
}

sub FHEMCMS_SatConnected {
    my ($upstream, $error) = @_;
    my $id = $upstream->{satId};
    my $state = $FHEMCMS_SAT_STREAMS{$id};
    if (!$state || $error || !$upstream->{conn}) {
        HttpUtils_Close($upstream);
        return FHEMCMS_SatStreamClose($id);
    }
    my $source = $state->{source};
    $state->{request} = "GET /$source->{reference} HTTP/1.0\r\nHost: $source->{host}:$source->{port}\r\nConnection: close\r\n\r\n";
    $state->{response} = '';
    $upstream->{FD} = $upstream->{conn}->fileno();
    $upstream->{conn}->blocking(0);
    $upstream->{directWriteFn} = \&FHEMCMS_SatStreamWrite;
    $selectlist{$upstream} = $upstream;
}

sub FHEMCMS_SatStreamWrite {
    my ($upstream) = @_;
    my $state = $FHEMCMS_SAT_STREAMS{$upstream->{satId}};
    return if (!$state);
    my $written = syswrite($upstream->{conn}, $state->{request});
    return if (!defined($written) && ($!{EAGAIN} || $!{EWOULDBLOCK}));
    return FHEMCMS_SatStreamClose($state->{id}) if (!defined($written) || !$written);
    substr($state->{request}, 0, $written, '');
    if ($state->{request} eq '') {
        delete($upstream->{directWriteFn});
        $upstream->{directReadFn} = \&FHEMCMS_SatStreamRead;
    }
}

sub FHEMCMS_SatStreamRead {
    my ($upstream) = @_;
    my $state = $FHEMCMS_SAT_STREAMS{$upstream->{satId}};
    return if (!$state);
    my $read = sysread($upstream->{conn}, my $bytes, 65536);
    return if (!defined($read) && ($!{EAGAIN} || $!{EWOULDBLOCK}));
    return FHEMCMS_SatStreamClose($state->{id}) if (!defined($read) || !$read);
    $state->{last} = Time::HiRes::time();
    my $prefix = '';
    if (!$state->{started}) {
        $state->{response} .= $bytes;
        return FHEMCMS_SatStreamClose($state->{id}) if (length($state->{response}) > 81920);
        return if ($state->{response} !~ /\A(.*?)\r?\n\r?\n(.*)\z/s);
        my ($header, $body) = ($1, $2);
        return FHEMCMS_SatStreamClose($state->{id}) if (length($header) > 16384
            || $header !~ /\AHTTP\/1\.[01] 200(?:\s|\z)/
            || $header !~ /^Content-Type:\s*(?:video\/(?:mpeg|mp2t)|application\/octet-stream)(?:\s*;[^\r\n]*)?\s*\r?$/im
            || $header =~ /^(?:Transfer-Encoding|Content-Encoding):/im);
        $state->{started} = 1;
        $state->{response} = '';
        $prefix = "HTTP/1.1 200 OK\r\n$state->{headers}Content-Type: video/mp2t\r\n"
            . "X-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
            if (!$state->{source}{probeChannel});
        $bytes = $body;
    }
    if ($state->{source}{probeChannel}) {
        $state->{probeBytes} += length($bytes);
        return FHEMCMS_SatStreamProbeFail($state, 'SAT>IP-PMT nicht gefunden')
            if ($state->{probeBytes} > ($state->{probeLimit} // 1048576));
        $state->{probeBuffer} .= $bytes;
        my $buffer = \$state->{probeBuffer};
        while (length($$buffer) >= 377 && !$state->{probeAligned}) {
            if (substr($$buffer, 0, 1) eq "\x47" && substr($$buffer, 188, 1) eq "\x47"
                && substr($$buffer, 376, 1) eq "\x47") {
                $state->{probeAligned} = 1;
            } else {
                substr($$buffer, 0, 1, '');
            }
        }
        while ($state->{probeAligned} && length($$buffer) >= 188) {
            my $packet = substr($$buffer, 0, 188, '');
            return FHEMCMS_SatStreamProbeFail($state, 'Ungueltige MPEG-TS-Synchronisation')
                if (substr($packet, 0, 1) ne "\x47");
            my $pid = unpack('n', substr($packet, 1, 2)) & 0x1fff;
            my $pmtPid = $state->{source}{probeChannel}{pmt};
            if (!defined($pmtPid)) {
                next if ($pid != 0);
                my ($pats, $patError) = FHEMCMS::SatPsi::packets($state->{probePat} //= {}, $packet);
                return FHEMCMS_SatStreamProbeFail($state, $patError) if (defined($patError));
                for my $section (@{$pats}) {
                    my ($pat) = FHEMCMS::SatPsi::pat($section);
                    $state->{source}{probeChannel}{pmt} =
                        $pat->{programs}{$state->{source}{probeChannel}{serviceId}} if ($pat);
                }
                next;
            }
            next if ($pid != $pmtPid);
            my ($sections, $error) = FHEMCMS::SatPsi::packets($state->{probePsi}, $packet);
            return FHEMCMS_SatStreamProbeFail($state, $error) if (defined($error));
            for my $section (@{$sections}) {
                my $channel = $state->{source}{probeChannel};
                my ($info, $sectionError) = FHEMCMS::SatPsi::section($section);
                next if (!defined($sectionError) && $info->{table} == 2
                    && $info->{extension} != $channel->{serviceId});
                my ($dolby, $pmtError) = FHEMCMS_SatAudioPmt($section, $channel, $state->{source}{audioSelection});
                return FHEMCMS_SatStreamProbeFail($state, $pmtError) if (defined($pmtError));
                if ($state->{source}{audioSelection} eq 'tracks') {
                    my $body = JSON::PP->new->utf8->encode({status => 'done', %{$dolby}});
                    my $client = $state->{client};
                    my $headers = $state->{headers};
                    delete($client->{'.fhemcmsSatId'});
                    delete($client->{inform});
                    delete($state->{client});
                    FHEMCMS_SatStreamClose($state->{id});
                    my $response = "HTTP/1.1 200 OK\r\n${headers}Content-Type: application/json; charset=utf-8\r\n"
                        . "X-Content-Type-Options: nosniff\r\nContent-Length: " . length($body)
                        . "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n$body";
                    TcpServer_Close($client, 1, 1)
                        if (!FW_addToWritebuffer($client, $response, 'FHEMCMS_SatRejectDone', 0, 1));
                    return;
                }
                if ($state->{source}{enigma}) {
                    # Dieselbe Verbindung weiterverwenden, ohne erneut einen Tuner zu belegen.
                    $state->{source}{pat} = FHEMCMS_SatPat($channel->{serviceId}, $channel->{pmt});
                    delete($state->{source}{probeChannel});
                    $state->{dolbyPmt} = $dolby->{section};
                    $state->{pmtPid} = $channel->{pmt};
                    $state->{tsAligned} = 1;
                    $state->{tsBuffer} = '';
                    my ($packets, $packetError) = FHEMCMS_SatStreamPackets($state, $$buffer);
                    return FHEMCMS_SatStreamClose($state->{id}) if (defined($packetError));
                    delete @{$state}{qw(probeStarted probeBuffer probePsi probePat probeBytes probeAligned)};
                    delete($selectlist{$upstream});
                    my $response = "HTTP/1.1 200 OK\r\n$state->{headers}Content-Type: video/mp2t\r\n"
                        . "X-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\n"
                        . "Connection: close\r\n\r\n$packets";
                    FHEMCMS_SatStreamClose($state->{id})
                        if (!FW_addToWritebuffer($state->{client}, $response, 'FHEMCMS_SatStreamDrain', 0, 1));
                    return;
                }
                my $source = FHEMCMS_SatIPHttpSource($state->{source}{host},
                    {%{$channel}, apid => $dolby->{pid}}, 0, $dolby->{pcr});
                return FHEMCMS_SatStreamProbeFail($state, 'Ungueltige Tonspur') if (!$source);
                delete($selectlist{$upstream});
                HttpUtils_Close($upstream);
                $state->{source} = $source;
                $state->{epgService} = $channel->{serviceId};
                $state->{epgStarted} = time();
                $state->{dolbyPmt} = $dolby->{section};
                $state->{pmtPid} = $channel->{pmt};
                delete @{$state}{qw(probeStarted probeBuffer probePsi probeBytes probeAligned started)};
                return FHEMCMS_SatResolved("$state->{id}|$source->{host}");
            }
        }
        return;
    }
    if (exists($state->{tsBuffer})) {
        my ($packets, $error) = FHEMCMS_SatStreamPackets($state, $bytes);
        if (defined($error)) {
            Log3($state->{cms}, 3, "FHEMCMS: SAT>IP-Stream: $error");
            return FHEMCMS_SatStreamClose($state->{id});
        }
        $bytes = $packets;
    }
    $bytes = $prefix . $bytes;
    return if ($bytes eq '');
    delete($selectlist{$upstream});
    return FHEMCMS_SatStreamClose($state->{id})
        if (!FW_addToWritebuffer($state->{client}, $bytes, 'FHEMCMS_SatStreamDrain', 0, 1));
}

sub FHEMCMS_SatStreamProbeFail {
    my ($state, $error) = @_;
    Log3($state->{cms}, 3, "FHEMCMS: SAT>IP-Stream: $error");
    my $client = $state->{client};
    my $headers = $state->{headers};
    my $unavailable = $error eq 'SATIP_AC3_UNAVAILABLE' || $error eq 'SATIP_AUDIO_UNAVAILABLE';
    my $status = $unavailable ? '422 Unprocessable Entity' : '502 Bad Gateway';
    my $body = $unavailable ? $error : 'SATIP_STREAM_ERROR';
    delete($client->{'.fhemcmsSatId'});
    delete($client->{inform});
    delete($state->{client});
    FHEMCMS_SatStreamClose($state->{id});
    my $response = "HTTP/1.1 $status\r\n${headers}Content-Type: text/plain; charset=utf-8\r\n"
        . 'Content-Length: ' . length($body) . "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n$body";
    TcpServer_Close($client, 1, 1) if (!FW_addToWritebuffer($client, $response, 'FHEMCMS_SatRejectDone', 0, 1));
}

sub FHEMCMS_SatStreamDrain {
    my ($client) = @_;
    my $state = $FHEMCMS_SAT_STREAMS{$client->{'.fhemcmsSatId'} // ''};
    return if (!$state);
    $state->{last} = Time::HiRes::time();
    my $upstream = $state->{upstream};
    return FHEMCMS_SatStreamClose($state->{id}) if (!$upstream || !defined($upstream->{FD}));
    $selectlist{$upstream} = $upstream;
}

sub FHEMCMS_SatStreamCheck {
    my ($state) = @_;
    return if (!$FHEMCMS_SAT_STREAMS{$state->{id}});
    return FHEMCMS_SatStreamProbeFail($state, 'Zeitueberschreitung bei SAT>IP-PMT')
        if ($state->{probeStarted} && Time::HiRes::time() - $state->{probeStarted} > 8);
    return FHEMCMS_SatStreamClose($state->{id}) if (!defined($state->{client}{FD})
        || Time::HiRes::time() - $state->{last} > 30);
    InternalTimer(Time::HiRes::time() + 1, 'FHEMCMS_SatStreamCheck', $state, 0);
}

sub FHEMCMS_SatStreamClose {
    my ($id) = @_;
    my $state = delete($FHEMCMS_SAT_STREAMS{$id});
    return if (!$state);
    RemoveInternalTimer($state);
    BlockingKill($state->{worker}) if ($state->{worker});
    if ($state->{upstream}) {
        delete($selectlist{$state->{upstream}});
        HttpUtils_Close($state->{upstream});
    }
    my $client = $state->{client};
    if ($client) {
        delete($client->{'.fhemcmsSatId'});
        delete($client->{inform});
        TcpServer_Close($client, 1, 1) if (defined($client->{FD}));
    }
}

1;