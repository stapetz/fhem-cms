package main;

use strict;
use warnings;
use Socket qw(inet_aton inet_ntoa);
use Time::HiRes ();

our (%attr, %defs, %selectlist, @FW_httpheader, $FW_chash, $FW_headerlines);
our %FHEMCMS_SAT_STREAMS;
our $FHEMCMS_SAT_STREAM_SEQUENCE;
$FHEMCMS_SAT_STREAM_SEQUENCE //= 0;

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

    # Fallback auf den aktuell am Receiver laufenden Sender
    if (!defined($reference) || ref($reference)) {
        return undef if (ref($device->{READINGS}) ne 'HASH' || ref($device->{READINGS}{servicereference}) ne 'HASH');
        $reference = $device->{READINGS}{servicereference}{VAL};
    }

    return undef if (!defined($reference) || ref($reference)
        || $reference !~ /\A(?:[0-9A-Fa-f]{1,8}:){10}\z/);
    return {host => $host, port => $mode eq 'original' ? 8001 : 8002, reference => $reference};
}

sub FHEMCMS_SatStreamEndpoint {
    my ($path) = @_;
    my ($rawPath, $query) = defined($path) && !ref($path) ? split(/\?/, $path, 2) : ('', '');
    my ($channel) = ($query // '') =~ /(?:^|&)channel=([A-Za-z0-9_.+-]{1,32})(?:&|$)/;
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
        || keys(%FHEMCMS_SAT_STREAMS) >= 2 || ($attr{global}{proxy} // '') ne '');
    my ($dirError, $dir) = FHEMCMS_CreateDataDir($cms, 1);
    return $reject->() if (defined($dirError));
    my ($config, $configError) = FHEMCMS_ReadVersion5State($dir, 1);
    return $reject->() if (defined($configError) || ref($config->{live}{pages}) ne 'ARRAY');
    my ($widget) = grep { $_->{id} eq $widgetId && $_->{type} eq 'sat-receiver' }
        map { @{$_->{widgets}} } @{$config->{live}{pages}};
    return $reject->() if (!$widget || !Authorized($FW_chash, 'devicename', $widget->{device}));
    my $source = FHEMCMS_SatStreamSource($widget->{device}, $widget->{streamMode}, $channel);
    return $reject->() if (!$source || !defined(&BlockingCall));

    my $id = ++$FHEMCMS_SAT_STREAM_SEQUENCE;
    my $state = {id => $id, cms => $cms, source => $source, client => $FW_chash,
        headers => $FW_headerlines // '', last => Time::HiRes::time()};
    $FHEMCMS_SAT_STREAMS{$id} = $state;
    $FW_chash->{inform} = {type => 'sat-stream', devices => {}};
    $FW_chash->{'.fhemcmsSatId'} = $id;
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
    if (!$state->{started}) {
        $state->{response} .= $bytes;
        return FHEMCMS_SatStreamClose($state->{id}) if (length($state->{response}) > 81920);
        return if ($state->{response} !~ /\A(.*?)\r?\n\r?\n(.*)\z/s);
        my ($header, $body) = ($1, $2);
        return FHEMCMS_SatStreamClose($state->{id}) if (length($header) > 16384
            || $header !~ /\AHTTP\/1\.[01] 200(?:\s|\z)/
            || $header !~ /^Content-Type:\s*(?:video\/(?:mpeg|mp2t)|application\/octet-stream)(?:\s*;[^\r\n]*)?\s*\r?$/im
            || $header =~ /^Transfer-Encoding:/im);
        $state->{started} = 1;
        $state->{response} = '';
        $bytes = "HTTP/1.1 200 OK\r\n$state->{headers}Content-Type: video/mp2t\r\n"
            . "X-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n$body";
    }
    return if ($bytes eq '');
    delete($selectlist{$upstream});
    return FHEMCMS_SatStreamClose($state->{id})
        if (!FW_addToWritebuffer($state->{client}, $bytes, 'FHEMCMS_SatStreamDrain', 0, 1));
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
    HttpUtils_Close($state->{upstream}) if ($state->{upstream});
    my $client = $state->{client};
    delete($client->{'.fhemcmsSatId'});
    delete($client->{inform});
    TcpServer_Close($client, 1, 1) if (defined($client->{FD}));
}

1;