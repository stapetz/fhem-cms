package main;

use strict;
use warnings;
use Digest::SHA qw(sha256_hex);
use File::Spec;
use IO::Socket::INET;
use JSON::PP ();
use MIME::Base64 qw(decode_base64 encode_base64);
use POSIX qw(strftime);
use Socket qw(AF_INET inet_aton);
use Time::HiRes ();

our (%attr, %defs, %FHEMCMS_NETWORK_SCAN_JOBS);
our $FHEMCMS_MAX_CONFIG_BYTES;
our $FHEMCMS_NETWORK_SCAN_TIMEOUT = 45;
our $FHEMCMS_NETWORK_SCAN_SEQUENCE = 0;
our $FHEMCMS_NETWORK_DNS_LOOKUP_TIMEOUT = 0.4;
our $FHEMCMS_NETWORK_DNS_BUDGET = 20;

my $FHEMCMS_NETWORK_MAC = qr/\A(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\z/;
my $FHEMCMS_NETWORK_DEVICE_FIELDS = [qw(mac ip hostname hostnameSource hostnameLastResolved customName vendor role parentMac
    parentId connectionType online state critical ignored firstSeen lastSeen notes icon)];
my $FHEMCMS_NETWORK_META_FIELDS = [qw(version lastScan scanDurationSec scanToken subnet gatewayIp gatewayMac hostIp hostMac)];

sub FHEMCMS_NetworkScanSubnetInfo {
    my ($subnet) = @_;
    return (undef, 'Es wird ein privates IPv4-CIDR-Netz benoetigt')
        if (!defined($subnet) || ref($subnet));
    my ($ip, $prefix) = $subnet =~ /\A((?:[0-9]{1,3}\.){3}[0-9]{1,3})\/(2[4-9]|30)\z/;
    return (undef, 'Privates Netz muss ein CIDR von /24 bis /30 sein') if (!defined($prefix));
    my @octets = split(/\./, $ip, -1);
    return (undef, 'CIDR enthaelt eine ungueltige IPv4-Adresse')
        if (@octets != 4 || grep { !/\A(?:0|[1-9][0-9]{0,2})\z/ || $_ > 255 } @octets);
    return (undef, 'CIDR erlaubt nur RFC1918-Privatnetze')
        if ($octets[0] != 10
            && !($octets[0] == 172 && $octets[1] >= 16 && $octets[1] <= 31)
            && !($octets[0] == 192 && $octets[1] == 168));

    my $number = (($octets[0] * 256 + $octets[1]) * 256 + $octets[2]) * 256 + $octets[3];
    my $size = 2 ** (32 - $prefix);
    my $network = int($number / $size) * $size;
    return (undef, 'CIDR muss die ausgerichtete Netzwerkadresse enthalten')
        if ($network != $number);
    return ({network => $network, broadcast => $network + $size - 1, prefix => 0 + $prefix}, undef);
}

sub FHEMCMS_NetworkSubnetError {
    my (undef, $error) = FHEMCMS_NetworkScanSubnetInfo(@_);
    return $error;
}

sub FHEMCMS_NetworkScanIPv4 {
    my ($number) = @_;
    return join('.', unpack('C4', pack('N', $number)));
}

sub FHEMCMS_NetworkScanParseArp {
    my ($text, $subnet) = @_;
    my ($range, $rangeError) = FHEMCMS_NetworkScanSubnetInfo($subnet);
    return (undef, $rangeError) if (defined($rangeError));
    return (undef, 'ARP-Tabelle ist ungueltig') if (!defined($text) || ref($text) || length($text) > 262144);

    my %seen;
    my @devices;
    for my $line (split(/\n/, $text)) {
        $line =~ s/\A\s+//;
        my ($ip, $hardwareType, $flags, $mac) = split(/\s+/, $line);
        next if (!defined($mac) || !defined($flags) || $flags !~ /\A0x[0-9A-Fa-f]+\z/
            || !(hex($flags) & 0x2) || $mac !~ $FHEMCMS_NETWORK_MAC);
        my @octets = split(/\./, $ip // '', -1);
        next if (@octets != 4 || grep { !/\A(?:0|[1-9][0-9]{0,2})\z/ || $_ > 255 } @octets);
        my $number = (($octets[0] * 256 + $octets[1]) * 256 + $octets[2]) * 256 + $octets[3];
        next if ($number <= $range->{network} || $number >= $range->{broadcast});
        my $normalizedMac = uc($mac);
        next if ($normalizedMac eq '00:00:00:00:00:00' || $seen{$normalizedMac}++);
        push(@devices, {
            mac => $normalizedMac,
            ip => $ip,
            role => 'unknown',
            connectionType => 'unknown',
            state => 'online',
            online => JSON::PP::true,
        });
    }
    return (\@devices, undef);
}

sub FHEMCMS_NetworkScanGetHostByAddr {
    my ($address, $family) = @_;
    return scalar gethostbyaddr($address, $family);
}

sub FHEMCMS_NetworkScanResolveHostname {
    my ($ip, $subnet) = @_;
    return undef if (!defined($ip) || ref($ip) || $ip !~ /\A(?:[0-9]{1,3}\.){3}[0-9]{1,3}\z/);
    my ($range, $rangeError) = FHEMCMS_NetworkScanSubnetInfo($subnet);
    return undef if (defined($rangeError));
    my @octets = split(/\./, $ip, -1);
    return undef if (@octets != 4 || grep { !/\A(?:0|[1-9][0-9]{0,2})\z/ || $_ > 255 } @octets);
    my $address = inet_aton($ip);
    return undef if (!defined($address));
    my $number = unpack('N', $address);
    return undef if ($number <= $range->{network} || $number >= $range->{broadcast});

    my $hostname;
    my $resolved = eval {
        local $SIG{ALRM} = sub { die "Reverse DNS lookup timed out\n"; };
        Time::HiRes::alarm($FHEMCMS_NETWORK_DNS_LOOKUP_TIMEOUT);
        $hostname = FHEMCMS_NetworkScanGetHostByAddr($address, AF_INET);
        Time::HiRes::alarm(0);
        1;
    };
    Time::HiRes::alarm(0);
    return undef if (!$resolved || !defined($hostname) || ref($hostname));
    $hostname =~ s/\.\z//;
    my $label = qr/[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?/;
    return undef if (length($hostname) > 253 || $hostname !~ /\A$label(?:\.$label)*\z/);
    return lc($hostname);
}

sub FHEMCMS_NetworkScanResolveHostnames {
    my ($devices, $subnet) = @_;
    return (0, 0) if (ref($devices) ne 'ARRAY');
    my $deadline = Time::HiRes::time() + $FHEMCMS_NETWORK_DNS_BUDGET;
    my ($attempted, $resolved) = (0, 0);
    for my $device (@{$devices}) {
        last if (Time::HiRes::time() >= $deadline);
        next if (ref($device) ne 'HASH' || !defined($device->{ip}));
        $device->{hostnameLookupAttempted} = 1;
        $attempted++;
        my $hostname = FHEMCMS_NetworkScanResolveHostname($device->{ip}, $subnet);
        if (defined($hostname)) {
            $device->{hostname} = $hostname;
            $resolved++;
        }
    }
    return ($attempted, $resolved);
}

sub FHEMCMS_NetworkMapLoad {
    my ($dataDir) = @_;
    my $path = File::Spec->catfile($dataDir, 'network.json');
    return ({meta => {version => 1}, devices => {}}, undef) if (!-e $path && !-l $path);
    return (undef, 'Symlink fuer network.json ist nicht erlaubt') if (-l $path);
    my ($bytes, $readError) = FHEMCMS_ReadFile($path);
    return (undef, $readError) if (defined($readError));
    my $data = eval { JSON::PP->new->utf8->decode($bytes) };
    return (undef, 'network.json enthaelt ungueltiges JSON') if ($@ || ref($data) ne 'HASH'
        || ref($data->{meta}) ne 'HASH' || ref($data->{devices}) ne 'HASH'
        || keys(%{$data->{devices}}) > 1024);

    my %meta = map { $_ => $data->{meta}{$_} }
        grep { exists($data->{meta}{$_}) } @{$FHEMCMS_NETWORK_META_FIELDS};
    $meta{version} = 1;
    my %devices;
    for my $mac (keys %{$data->{devices}}) {
        my $device = $data->{devices}{$mac};
        return (undef, 'network.json enthaelt einen ungueltigen MAC-Eintrag')
            if ($mac !~ $FHEMCMS_NETWORK_MAC || ref($device) ne 'HASH');
        my %safeDevice = map { $_ => $device->{$_} }
            grep { exists($device->{$_}) } @{$FHEMCMS_NETWORK_DEVICE_FIELDS};
        $safeDevice{mac} = uc($mac);
        $devices{uc($mac)} = \%safeDevice;
    }
    return ({meta => \%meta, devices => \%devices}, undef);
}

sub FHEMCMS_NetworkMapGet {
    my ($name) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return $dirError if (defined($dirError));
    my ($data, $readError) = FHEMCMS_NetworkMapLoad($dataDir);
    return $readError if (defined($readError));

    my $job = $FHEMCMS_NETWORK_SCAN_JOBS{$name};
    my $status = ref($job) eq 'HASH' ? ($job->{status} // 'idle')
        : defined($data->{meta}{lastScan}) ? 'done' : 'idle';
    my $subnet = ref($job) eq 'HASH' ? ($job->{subnet} // '') : ($data->{meta}{subnet} // '');
    my $configured = $subnet ne '' && !defined(FHEMCMS_NetworkSubnetError($subnet));
    my $result = {
        status => $status,
        scanConfigured => $configured ? JSON::PP::true : JSON::PP::false,
        subnet => $configured ? $subnet : '',
        meta => $data->{meta},
        devices => $data->{devices},
    };
    $result->{scanToken} = ref($job) eq 'HASH' ? ($job->{token} // '') : ($data->{meta}{scanToken} // '');
    $result->{error} = $job->{error} if (ref($job) eq 'HASH' && defined($job->{error}));
    return JSON::PP->new->utf8->canonical->encode($result);
}

sub FHEMCMS_NetworkMapUpdate {
    my ($name, $encoded) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
    return 'Ungueltiger Netzwerkgeraete-Datensatz'
        if (!defined($encoded) || ref($encoded) || length($encoded) > 8192
            || $encoded !~ /\A[A-Za-z0-9+\/=]+\z/);
    my $text = decode_base64($encoded);
    return 'Netzwerkgeraete-Datensatz ist zu gross' if (length($text) > 4096);
    my $update = eval { JSON::PP->new->utf8->decode($text) };
    return 'Netzwerkgeraete-Datensatz enthaelt ungueltiges JSON'
        if ($@ || ref($update) ne 'HASH');
    my %allowed = map { $_ => 1 } qw(mac customName role connectionType parentMac);
    return 'Netzwerkgeraete-Datensatz enthaelt unbekannte Felder'
        if (grep { !$allowed{$_} } keys %{$update});

    my $mac = uc($update->{mac} // '');
    return 'Ungueltige MAC-Adresse' if ($mac !~ $FHEMCMS_NETWORK_MAC);
    my $customName = $update->{customName};
    return 'Ungueltiger Anzeigename' if (!defined($customName) || ref($customName)
        || length($customName) > 64 || $customName =~ /[\x00-\x1f\x7f]/);
    my %roles = map { $_ => 1 } qw(gateway switch ap server nas iot camera printer client unknown);
        return 'Ungueltige Geraeterolle' if (!defined($update->{role}) || ref($update->{role}) || !$roles{$update->{role}});
    return 'Ungueltiger Verbindungstyp' if (!defined($update->{connectionType}) || ref($update->{connectionType})
        || $update->{connectionType} !~ /\A(?:lan|wlan|unknown)\z/);
    my $parentMac = uc($update->{parentMac} // '');
    return 'Ungueltige Parent-MAC-Adresse'
        if ($parentMac ne '' && $parentMac !~ $FHEMCMS_NETWORK_MAC);
    return 'Ein Geraet kann nicht sein eigener Parent sein' if ($parentMac ne '' && $parentMac eq $mac);
    return 'Linktyp erfordert einen bestaetigten Parent'
        if ($parentMac eq '' && $update->{connectionType} ne 'unknown');

    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return $dirError if (defined($dirError));
    my ($data, $readError) = FHEMCMS_NetworkMapLoad($dataDir);
    return $readError if (defined($readError));
    return 'Netzwerkgeraet wurde nicht im Inventar gefunden' if (!exists($data->{devices}{$mac}));
    if ($parentMac ne '') {
        return 'Parent-Geraet wurde nicht im Inventar gefunden' if (!exists($data->{devices}{$parentMac}));
        my %visited = ($mac => 1);
        my $cursor = $parentMac;
        for (1 .. 1024) {
            return 'Topologie darf keine Zyklen enthalten' if ($visited{$cursor}++);
            my $parent = $data->{devices}{$cursor};
            last if (ref($parent) ne 'HASH');
            my $next = uc($parent->{parentMac} // $parent->{parentId} // '');
            last if ($next eq '');
            return 'Topologie enthaelt eine ungueltige Parent-Referenz'
                if ($next !~ $FHEMCMS_NETWORK_MAC || !exists($data->{devices}{$next}));
            $cursor = $next;
        }
    }

    my $device = $data->{devices}{$mac};
    if ($customName ne '') { $device->{customName} = $customName; }
    else { delete($device->{customName}); }
    $device->{role} = $update->{role};
    $device->{connectionType} = $update->{connectionType};
    if ($parentMac ne '') { $device->{parentMac} = $parentMac; }
    else { delete($device->{parentMac}); delete($device->{parentId}); }
    my $json = JSON::PP->new->utf8->canonical->pretty->encode($data);
    return 'Netzwerkdaten ueberschreiten das Speicherlimit' if (length($json) > $FHEMCMS_MAX_CONFIG_BYTES);
    my $path = File::Spec->catfile($dataDir, 'network.json');
    return FHEMCMS_WizardAtomicWrite($path, $json);
}

sub FHEMCMS_NetworkScanResolveSubnet {
    my ($name, $source, $widgetId) = @_;
    return (undef, 'Ungueltige Scanquelle') if (!defined($source) || $source !~ /\A(?:live|draft)\z/);
    return (undef, 'Ungueltige Widget-ID') if (!FHEMCMS_ValidName($widgetId) || length($widgetId) > 64);
    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return (undef, $dirError) if (defined($dirError));
    my $filename = $source eq 'draft' ? 'draft.json' : 'config.json';
    my $path = File::Spec->catfile($dataDir, $filename);
    return (undef, 'Symlink fuer CMS-Konfiguration ist nicht erlaubt') if (-l $path);
    my ($text, $readError) = FHEMCMS_ReadFile($path);
    return (undef, $readError) if (defined($readError));
    my $config = eval { JSON::PP->new->utf8->decode($text) };
    return (undef, 'CMS-Konfiguration enthaelt ungueltiges JSON') if ($@ || ref($config) ne 'HASH');
    my $schema = $config->{schemaVersion};
    return (undef, 'Network-Map-Widget benoetigt Schema 5 bis 7')
        if (!defined($schema) || ref($schema) || $schema !~ /\A[567]\z/);
    my $validationError = FHEMCMS_ValidateConfig($config, 0 + $schema);
    return (undef, "CMS-Konfiguration ist ungueltig: $validationError") if (defined($validationError));

    my @matches = map { $_ }
        grep { ref($_) eq 'HASH' && ($_->{type} // '') eq 'network-map' && ($_->{id} // '') eq $widgetId }
        map { ref($_->{widgets}) eq 'ARRAY' ? @{$_->{widgets}} : () }
        ref($config->{pages}) eq 'ARRAY' ? @{$config->{pages}} : ();
    return (undef, 'Network-Map-Widget wurde in der gewaehlten Konfiguration nicht gefunden')
        if (@matches != 1);
    my $subnet = $matches[0]{subnet};
    my (undef, $subnetError) = FHEMCMS_NetworkScanSubnetInfo($subnet);
    return (undef, 'Das Network-Map-Widget enthaelt keinen gueltigen privaten CIDR-Bereich')
        if (defined($subnetError));
    return ($subnet, undef);
}

sub FHEMCMS_NetworkScanStart {
    my ($hash, $name, $source, $widgetId) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
    my ($subnet, $scopeError) = FHEMCMS_NetworkScanResolveSubnet($name, $source, $widgetId);
    return $scopeError if (defined($scopeError));
    my (undef, $subnetError) = FHEMCMS_NetworkScanSubnetInfo($subnet);
    return $subnetError if (defined($subnetError));
    return 'Asynchroner Netzwerkscan ist nicht verfuegbar' if (!defined(&BlockingCall));
    my $existing = $FHEMCMS_NETWORK_SCAN_JOBS{$name};
    return undef if (ref($existing) eq 'HASH' && ($existing->{status} // '') eq 'running');

    my $token = sha256_hex(join("\0", $name, $$, ++$FHEMCMS_NETWORK_SCAN_SEQUENCE, Time::HiRes::time()));
    my $request = {name => $name, source => $source, widgetId => $widgetId, subnet => $subnet, token => $token};
    my $arg = encode_base64(JSON::PP->new->utf8->canonical->encode($request), '');
    $FHEMCMS_NETWORK_SCAN_JOBS{$name} = {status => 'running', token => $token, subnet => $subnet};
    my $started = eval {
        BlockingCall('FHEMCMS_NetworkScanWorker', $arg, 'FHEMCMS_NetworkScanDone',
            $FHEMCMS_NETWORK_SCAN_TIMEOUT, 'FHEMCMS_NetworkScanAbort', $arg);
    };
    if ($@ || ref($started) ne 'HASH' || !defined($started->{pid}) || $started->{pid} !~ /\A-?\d+\z/) {
        $FHEMCMS_NETWORK_SCAN_JOBS{$name} = {status => 'error', token => $token,
            error => 'Netzwerkscan konnte nicht gestartet werden'};
        return 'Netzwerkscan konnte nicht gestartet werden';
    }
    return undef;
}

sub FHEMCMS_NetworkScanReadArp {
    my ($subnet) = @_;
    open(my $input, '<', '/proc/net/arp') or return (undef, 'Lokale ARP-Tabelle ist nicht verfuegbar');
    local $/;
    my $text = <$input>;
    close($input);
    return FHEMCMS_NetworkScanParseArp($text, $subnet);
}

sub FHEMCMS_NetworkScanProbe {
    my ($subnet) = @_;
    my ($range, $rangeError) = FHEMCMS_NetworkScanSubnetInfo($subnet);
    return (undef, $rangeError) if (defined($rangeError));
    my $hostCount = $range->{broadcast} - $range->{network} - 1;
    for my $offset (1 .. $hostCount) {
        my $ip = FHEMCMS_NetworkScanIPv4($range->{network} + $offset);
        my $socket = IO::Socket::INET->new(Proto => 'udp', PeerAddr => $ip, PeerPort => 33434);
        if ($socket) {
            $socket->send('');
            close($socket);
        }
        select(undef, undef, undef, 0.01);
    }
    select(undef, undef, undef, 0.25);
    return FHEMCMS_NetworkScanReadArp($subnet);
}

sub FHEMCMS_NetworkScanWorker {
    my ($arg) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($arg // '')) };
    return encode_base64(JSON::PP->new->utf8->encode('{}'), '')
        if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{name})
            || ($request->{token} // '') !~ /\A[0-9a-f]{64}\z/
            || defined(FHEMCMS_NetworkSubnetError($request->{subnet})));
    my $startedAt = Time::HiRes::time();
    my ($devices, $error) = FHEMCMS_NetworkScanProbe($request->{subnet});
    FHEMCMS_NetworkScanResolveHostnames($devices, $request->{subnet}) if (!$error);
    my $result = {
        name => $request->{name}, token => $request->{token}, subnet => $request->{subnet},
        error => $error,
        devices => $devices // [],
        scanDurationSec => int((Time::HiRes::time() - $startedAt) * 100 + 0.5) / 100,
    };
    return encode_base64(JSON::PP->new->utf8->canonical->encode($result), '');
}

sub FHEMCMS_NetworkScanDone {
    my ($encoded) = @_;
    my $result = eval { JSON::PP->new->utf8->decode(decode_base64($encoded // '')) };
    return if ($@ || ref($result) ne 'HASH' || !FHEMCMS_ValidName($result->{name}));
    my $job = $FHEMCMS_NETWORK_SCAN_JOBS{$result->{name}};
    return if (ref($job) ne 'HASH' || ($job->{token} // '') ne ($result->{token} // ''));
    if (defined($result->{error})) {
        $job->{status} = 'error';
        $job->{error} = 'Nachbarschaftsdaten konnten nicht gelesen werden';
        Log3($result->{name}, 2, "FHEMCMS ($result->{name}): Netzwerkscan fehlgeschlagen");
        return;
    }

    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($result->{name}, 1);
    if (defined($dirError)) {
        $job->{status} = 'error';
        $job->{error} = 'CMS-Datenverzeichnis ist nicht verfuegbar';
        return;
    }
    my ($data, $readError) = FHEMCMS_NetworkMapLoad($dataDir);
    if (defined($readError)) {
        $job->{status} = 'error';
        $job->{error} = 'Vorhandene Netzwerkdaten sind ungueltig';
        return;
    }

    my %devices = %{$data->{devices}};
    for my $device (values %devices) {
        $device->{state} = 'unknown';
        delete($device->{online});
    }
    my $now = strftime('%Y-%m-%d %H:%M:%S', localtime());
    for my $found (@{$result->{devices}}) {
        my $mac = uc($found->{mac} // '');
        next if ($mac !~ $FHEMCMS_NETWORK_MAC);
        my $old = $devices{$mac} // {};
        my %device = %{$old};
        @device{qw(mac ip state online)} = ($mac, $found->{ip}, 'online', JSON::PP::true);
        $device{role} //= 'unknown';
        $device{connectionType} //= 'unknown';
        if ($found->{hostnameLookupAttempted}) {
            if (defined($found->{hostname})) {
                $device{hostname} = $found->{hostname};
                $device{hostnameSource} = 'reverse-dns';
                $device{hostnameLastResolved} = $now;
            } elsif (($device{hostnameSource} // '') eq 'reverse-dns') {
                delete($device{hostname});
                delete($device{hostnameSource});
                delete($device{hostnameLastResolved});
            }
        }
        $device{firstSeen} //= $now;
        $device{lastSeen} = $now;
        $devices{$mac} = \%device;
    }
    my $meta = {%{$data->{meta}}, version => 1, lastScan => $now, scanToken => $result->{token},
        subnet => $result->{subnet}, scanDurationSec => $result->{scanDurationSec}};
    my $json = JSON::PP->new->utf8->canonical->pretty->encode({meta => $meta, devices => \%devices});
    if (length($json) > $FHEMCMS_MAX_CONFIG_BYTES) {
        $job->{status} = 'error';
        $job->{error} = 'Netzwerkdaten ueberschreiten das Speicherlimit';
        return;
    }
    my $path = File::Spec->catfile($dataDir, 'network.json');
    my $writeError = FHEMCMS_WizardAtomicWrite($path, $json);
    if (defined($writeError)) {
        $job->{status} = 'error';
        $job->{error} = 'Netzwerkdaten konnten nicht gespeichert werden';
        return;
    }
    $job->{status} = 'done';
    delete($job->{error});
    if (defined(&readingsBeginUpdate) && defined(&readingsBulkUpdate) && defined(&readingsEndUpdate)) {
        readingsBeginUpdate($defs{$result->{name}});
        readingsBulkUpdate($defs{$result->{name}}, 'netDevicesTotal', scalar(keys %devices));
        readingsBulkUpdate($defs{$result->{name}}, 'netDevicesOnline', scalar grep {
            ($_->{state} // '') eq 'online'
        } values %devices);
        readingsBulkUpdate($defs{$result->{name}}, 'netLastScan', $now);
        readingsEndUpdate($defs{$result->{name}}, 1);
    }
    Log3($result->{name}, 3, "FHEMCMS ($result->{name}): Netzwerkscan abgeschlossen");
    return;
}

sub FHEMCMS_NetworkScanAbort {
    my ($arg) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($arg // '')) };
    return if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{name}));
    my $job = $FHEMCMS_NETWORK_SCAN_JOBS{$request->{name}};
    return if (ref($job) ne 'HASH' || ($job->{token} // '') ne ($request->{token} // ''));
    $job->{status} = 'error';
    $job->{error} = 'Netzwerkscan hat das Zeitlimit ueberschritten';
    return;
}

sub FHEMCMS_NetworkScanCancel {
    my ($hash) = @_;
    return if (ref($hash) ne 'HASH');
    delete($FHEMCMS_NETWORK_SCAN_JOBS{$hash->{NAME} // ''});
    return;
}

1;