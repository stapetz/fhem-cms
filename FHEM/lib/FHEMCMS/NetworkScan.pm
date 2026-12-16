package main;

use strict;
use warnings;
use Digest::SHA qw(sha256_hex);
use Encode ();
use File::Spec;
use IO::Socket::INET;
use JSON::PP ();
use MIME::Base64 qw(decode_base64 encode_base64);
use POSIX qw(strftime);
use Socket qw(AF_INET inet_aton);
use Time::HiRes ();

our (%attr, %defs, %FHEMCMS_NETWORK_SCAN_JOBS, %FHEMCMS_NETWORK_PROBE_JOBS);
our $FHEMCMS_MAX_CONFIG_BYTES;
our $FHEMCMS_NETWORK_SCAN_TIMEOUT = 45;
our $FHEMCMS_NETWORK_SCAN_SEQUENCE = 0;
our $FHEMCMS_NETWORK_DNS_LOOKUP_TIMEOUT = 0.4;
our $FHEMCMS_NETWORK_DNS_BUDGET = 20;
our @FHEMCMS_NETWORK_PROBE_PORTS = (80, 443, 3000, 5000, 5001, 8006, 8080, 8081, 8083, 8123, 8443, 9000);
our $FHEMCMS_NETWORK_PROBE_MAX_PORTS = 12;
our $FHEMCMS_NETWORK_PROBE_PORT_TIMEOUT = 6;
our $FHEMCMS_NETWORK_PROBE_TIMEOUT = 90;

my $FHEMCMS_NETWORK_MAC = qr/\A(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\z/;
my $FHEMCMS_NETWORK_DEVICE_FIELDS = [qw(mac ip hostname hostnameSource hostnameLastResolved customName vendor role parentMac
    parentId connectionType online state critical ignored firstSeen lastSeen notes icon services roleSource)];
my $FHEMCMS_NETWORK_META_FIELDS = [qw(version lastScan scanDurationSec scanToken subnet gatewayIp gatewayMac hostIp hostMac)];

sub FHEMCMS_NetworkServicesValidate {
    my ($services) = @_;
    return (undef, 'Dienstliste muss eine Liste sein') if (ref($services) ne 'ARRAY' || @{$services} > 32);
    my (@validated, %ids);
    for my $service (@{$services}) {
        return (undef, 'Ungueltiger Diensteintrag')
            if (ref($service) ne 'HASH'
                || (grep { !exists($service->{$_}) } qw(id name url openMode confirmed))
                || (grep { !/\A(?:id|name|url|openMode|confirmed|appType|serverSoftware|embeddable|faviconUrl)\z/ }
                    keys(%{$service})));
        my ($id,$name,$url,$mode,$confirmed) = @{$service}{qw(id name url openMode confirmed)};
        return (undef, 'Ungueltige Dienstkennung')
            if (!defined($id) || ref($id) || $id !~ /\A[A-Za-z0-9_-]{1,64}\z/ || $ids{$id}++);
        return (undef, 'Ungueltiger Dienstname')
            if (!defined($name) || ref($name) || $name !~ /\S/ || length($name) > 64
                || $name =~ /[\x00-\x1f\x7f]/);
        return (undef, 'Ungueltige Dienst-URL')
            if (!defined($url) || ref($url) || length($url) > 512
                || $url =~ /[\x00-\x20\x7f?#]/);
        my ($scheme,$authority,$suffix) = $url =~ /\A(https?):\/\/([^\/?#]+)([^#]*)\z/i;
        return (undef, 'Nur explizite HTTP- oder HTTPS-URLs ohne Zugangsdaten sind erlaubt')
            if (!defined($scheme) || $authority =~ /\@/);
        my ($host,$port) = $authority =~ /\A([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?::([0-9]{1,5}))?\z/;
        return (undef, 'Ungueltiger Dienst-Host oder Port') if (!defined($host)
            || (defined($port) && ($port < 1 || $port > 65535)));
        return (undef, 'Ungueltige IPv4-Adresse in Dienst-URL')
            if ($host =~ /\A[0-9.]+\z/ && $host !~ /\A(?:[0-9]{1,3}\.){3}[0-9]{1,3}\z/);
        if ($host =~ /\A(?:[0-9]{1,3}\.){3}[0-9]{1,3}\z/) {
            my @octets = split(/\./, $host);
            return (undef, 'Ungueltige IPv4-Adresse in Dienst-URL')
                if (grep { !/\A(?:0|[1-9][0-9]{0,2})\z/ || $_ > 255 } @octets);
        }
        return (undef, 'Ungueltiger Dienstpfad')
            if (!defined($suffix) || $suffix =~ /[\x00-\x20\x7f]/);
        return (undef, 'Ungueltiger Dienst-Startmodus')
            if (!defined($mode) || ref($mode) || $mode !~ /\A(?:tab|modal|smart)\z/);
        return (undef, 'Dienst muss ausdruecklich bestaetigt sein')
            if (!JSON::PP::is_bool($confirmed) || !$confirmed);
        my ($appType,$server,$embeddable,$favicon) = @{$service}{qw(appType serverSoftware embeddable faviconUrl)};
        return (undef, 'Ungueltige Dienst-Metadaten')
            if ((exists($service->{appType}) && (!defined($appType) || ref($appType)
                    || $appType !~ /\A[a-z0-9_-]{1,32}\z/))
                || (exists($service->{serverSoftware}) && (!defined($server) || ref($server) || $server !~ /\S/
                    || length($server) > 40 || $server =~ /[\x00-\x1f\x7f]/))
                || (exists($service->{embeddable}) && !JSON::PP::is_bool($embeddable))
                || (exists($service->{faviconUrl}) && (!defined($favicon) || ref($favicon) || length($favicon) > 512
                    || $favicon !~ /\Ahttps?:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?\/[\x21-\x7e]*\z/i
                    || $favicon =~ /["'<>\\`#]/)));
        push(@validated,{id => $id,name => $name,url => $url,openMode => $mode,confirmed => JSON::PP::true,
            (exists($service->{appType}) ? (appType => $appType) : ()),
            (exists($service->{serverSoftware}) ? (serverSoftware => $server) : ()),
            (exists($service->{embeddable}) ? (embeddable => $embeddable ? JSON::PP::true : JSON::PP::false) : ()),
            (exists($service->{faviconUrl}) ? (faviconUrl => $favicon) : ())});
    }
    return (\@validated, undef);
}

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
        if (exists($safeDevice{services})) {
            my ($services,$serviceError) = FHEMCMS_NetworkServicesValidate($safeDevice{services});
            return (undef, "network.json enthaelt eine ungueltige Dienstliste: $serviceError")
                if (defined($serviceError));
            $safeDevice{services} = $services;
        }
        delete($safeDevice{roleSource})
            if (exists($safeDevice{roleSource}) && (ref($safeDevice{roleSource})
                || ($safeDevice{roleSource} // '') !~ /\A(?:manual|oui)\z/));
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
    FHEMCMS_NetworkOuiApply($data->{devices});
    my $result = {
        status => $status,
        scanConfigured => $configured ? JSON::PP::true : JSON::PP::false,
        subnet => $configured ? $subnet : '',
        meta => $data->{meta},
        devices => $data->{devices},
    };
    $result->{scanToken} = ref($job) eq 'HASH' ? ($job->{token} // '') : ($data->{meta}{scanToken} // '');
    $result->{error} = $job->{error} if (ref($job) eq 'HASH' && defined($job->{error}));
    $result->{oui} = FHEMCMS_NetworkOuiStatus($name, $dataDir);
    my $probe = $FHEMCMS_NETWORK_PROBE_JOBS{$name};
    $result->{probe} = {map { $_ => $probe->{$_} } grep { defined($probe->{$_}) }
        qw(status token mac found added error)} if (ref($probe) eq 'HASH');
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
    my %allowed = map { $_ => 1 } qw(mac customName role connectionType parentMac services);
    return 'Netzwerkgeraete-Datensatz enthaelt unbekannte Felder'
        if (grep { !$allowed{$_} } keys %{$update});

    my $mac = uc($update->{mac} // '');
    return 'Ungueltige MAC-Adresse' if ($mac !~ $FHEMCMS_NETWORK_MAC);
    my $customName = $update->{customName};
    return 'Ungueltiger Anzeigename' if (!defined($customName) || ref($customName)
        || length($customName) > 64 || $customName =~ /[\x00-\x1f\x7f]/);
    my %roles = map { $_ => 1 } qw(gateway switch ap server nas iot media camera printer client unknown);
        return 'Ungueltige Geraeterolle' if (!defined($update->{role}) || ref($update->{role}) || !$roles{$update->{role}});
    return 'Ungueltiger Verbindungstyp' if (!defined($update->{connectionType}) || ref($update->{connectionType})
        || $update->{connectionType} !~ /\A(?:lan|wlan|unknown)\z/);
    my $parentMac = uc($update->{parentMac} // '');
    return 'Ungueltige Parent-MAC-Adresse'
        if ($parentMac ne '' && $parentMac !~ $FHEMCMS_NETWORK_MAC);
    return 'Ein Geraet kann nicht sein eigener Parent sein' if ($parentMac ne '' && $parentMac eq $mac);
    return 'Linktyp erfordert einen bestaetigten Parent'
        if ($parentMac eq '' && $update->{connectionType} ne 'unknown');
    my $services;
    if (exists($update->{services})) {
        my ($validated,$serviceError) = FHEMCMS_NetworkServicesValidate($update->{services});
        return $serviceError if (defined($serviceError));
        $services = $validated;
    }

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
    # Nur eine vom Herstellervorschlag abweichende Wahl gilt als manuell; ein unveraendert gespeicherter
    # Vorschlag bleibt als solcher markiert (roleSource "oui") und gilt nicht als bestaetigt.
    FHEMCMS_NetworkOuiApply({$mac => $device});
    $device->{roleSource} = 'manual' if ($update->{role} ne ($device->{role} // 'unknown'));
    if ($customName ne '') { $device->{customName} = $customName; }
    else { delete($device->{customName}); }
    $device->{role} = $update->{role};
    $device->{connectionType} = $update->{connectionType};
    if ($parentMac ne '') { $device->{parentMac} = $parentMac; }
    else { delete($device->{parentMac}); delete($device->{parentId}); }
    $device->{services} = $services if (defined($services));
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
    FHEMCMS_NetworkOuiApply(\%devices, $dataDir);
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
    delete($FHEMCMS_NETWORK_PROBE_JOBS{$hash->{NAME} // ''});
    return;
}

sub FHEMCMS_NetworkProbePrivateIp {
    my ($ip) = @_;
    return 0 if (!defined($ip) || ref($ip) || $ip !~ /\A(?:[0-9]{1,3}\.){3}[0-9]{1,3}\z/);
    my @octets = split(/\./, $ip);
    return 0 if (grep { !/\A(?:0|[1-9][0-9]{0,2})\z/ || $_ > 255 } @octets);
    return ($octets[0] == 10 || ($octets[0] == 172 && $octets[1] >= 16 && $octets[1] <= 31)
        || ($octets[0] == 192 && $octets[1] == 168)) ? 1 : 0;
}

# Akzeptiert nur URLs, deren Host exakt die IPv4-Adresse des Inventargeraets ist.
sub FHEMCMS_NetworkProbeUrlParts {
    my ($url, $ip) = @_;
    return undef if (!defined($url) || ref($url) || !defined($ip) || length($url) > 512
        || $url !~ /\A[\x21-\x7e]+\z/);
    my ($scheme, $host, $port, $path) = $url
        =~ m{\A(https?)://((?:[0-9]{1,3}\.){3}[0-9]{1,3})(?::([1-9][0-9]{0,4}))?(/[^?#]*)?\z}i;
    return undef if (!defined($scheme) || $host ne $ip || (defined($port) && $port > 65535));
    $scheme = lc($scheme);
    return {scheme => $scheme, port => defined($port) ? 0 + $port : $scheme eq 'https' ? 443 : 80,
        path => $path // ''};
}

sub FHEMCMS_NetworkProbeTargets {
    my ($ip, $ports, $url) = @_;
    return (undef, 'Geraet besitzt keine private IPv4-Adresse') if (!FHEMCMS_NetworkProbePrivateIp($ip));
    my (@ports, %seen);
    if (defined($ports)) {
        return (undef, "Portliste muss 1 bis $FHEMCMS_NETWORK_PROBE_MAX_PORTS Ports enthalten")
            if (ref($ports) ne 'ARRAY' || !@{$ports} || @{$ports} > $FHEMCMS_NETWORK_PROBE_MAX_PORTS);
        for my $port (@{$ports}) {
            return (undef, 'Ungueltiger oder doppelter Port')
                if (!defined($port) || ref($port) || $port !~ /\A[1-9][0-9]{0,4}\z/ || $port > 65535
                    || $seen{0 + $port}++);
            push(@ports, 0 + $port);
        }
    }
    return (undef, 'URL muss auf die IPv4-Adresse dieses Geraets zeigen, ohne Zugangsdaten, Query oder Fragment')
        if (defined($url) && !defined(FHEMCMS_NetworkProbeUrlParts($url, $ip)));
    @ports = @FHEMCMS_NETWORK_PROBE_PORTS if (!@ports && !defined($url));
    return ({ip => $ip, ports => \@ports, (defined($url) ? (url => $url) : ())}, undef);
}

sub FHEMCMS_NetworkProbeStart {
    my ($hash, $name, $encoded) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
    return 'Ungueltige Dienstabfrage'
        if (!defined($encoded) || ref($encoded) || length($encoded) > 2048
            || $encoded !~ /\A[A-Za-z0-9+\/=]+\z/);
    my $input = eval { JSON::PP->new->utf8->decode(decode_base64($encoded)) };
    return 'Dienstabfrage enthaelt ungueltiges JSON' if ($@ || ref($input) ne 'HASH');
    return 'Dienstabfrage enthaelt unbekannte Felder' if (grep { !/\A(?:mac|ports|url)\z/ } keys %{$input});
    return 'Ungueltige MAC-Adresse'
        if (!defined($input->{mac}) || ref($input->{mac}) || $input->{mac} !~ $FHEMCMS_NETWORK_MAC);
    my $mac = uc($input->{mac});
    return 'Asynchrone Web-UI-Erkennung ist nicht verfuegbar' if (!defined(&BlockingCall));
    my $existing = $FHEMCMS_NETWORK_PROBE_JOBS{$name};
    return 'Web-UI-Erkennung laeuft bereits'
        if (ref($existing) eq 'HASH' && ($existing->{status} // '') eq 'running');

    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return $dirError if (defined($dirError));
    my ($data, $readError) = FHEMCMS_NetworkMapLoad($dataDir);
    return $readError if (defined($readError));
    my $device = $data->{devices}{$mac};
    return 'Netzwerkgeraet wurde nicht im Inventar gefunden' if (ref($device) ne 'HASH');
    my ($targets, $targetError) = FHEMCMS_NetworkProbeTargets($device->{ip}, $input->{ports}, $input->{url});
    return $targetError if (defined($targetError));

    my $token = sha256_hex(join("\0", $name, $$, ++$FHEMCMS_NETWORK_SCAN_SEQUENCE, Time::HiRes::time()));
    my $arg = encode_base64(JSON::PP->new->utf8->canonical->encode(
        {%{$targets}, name => $name, mac => $mac, token => $token}), '');
    $FHEMCMS_NETWORK_PROBE_JOBS{$name} = {status => 'running', token => $token, mac => $mac};
    my $started = eval {
        BlockingCall('FHEMCMS_NetworkProbeWorker', $arg, 'FHEMCMS_NetworkProbeDone',
            $FHEMCMS_NETWORK_PROBE_TIMEOUT, 'FHEMCMS_NetworkProbeAbort', $arg);
    };
    if ($@ || ref($started) ne 'HASH' || !defined($started->{pid}) || $started->{pid} !~ /\A-?\d+\z/) {
        $FHEMCMS_NETWORK_PROBE_JOBS{$name} = {status => 'error', token => $token, mac => $mac,
            error => 'Web-UI-Erkennung konnte nicht gestartet werden'};
        return 'Web-UI-Erkennung konnte nicht gestartet werden';
    }
    return undef;
}

# Laeuft nur im BlockingCall-Kindprozess: ein haengender Port verwirft nicht die uebrigen Treffer.
sub FHEMCMS_NetworkProbeGuarded {
    my ($probe) = @_;
    my $found;
    my $finished = eval {
        local $SIG{ALRM} = sub { die "HTTP probe timed out\n"; };
        Time::HiRes::alarm($FHEMCMS_NETWORK_PROBE_PORT_TIMEOUT);
        $found = $probe->();
        Time::HiRes::alarm(0);
        1;
    };
    Time::HiRes::alarm(0);
    return ($finished && ref($found) eq 'ARRAY') ? @{$found} : ();
}

sub FHEMCMS_NetworkProbeText {
    my ($value, $max) = @_;
    return '' if (!defined($value) || ref($value));
    my $text = $value;
    if (!utf8::is_utf8($text)) {
        my $decoded = eval { Encode::decode('UTF-8', $text, Encode::FB_CROAK | Encode::LEAVE_SRC) };
        $text = defined($decoded) ? $decoded : Encode::decode('ISO-8859-1', $text);
    }
    $text =~ s/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/ /g;
    $text =~ s/\s+/ /g;
    $text =~ s/\A | \z//g;
    $text = substr($text, 0, $max);
    chop($text) while (length(Encode::encode('UTF-16LE', $text)) > 2 * $max);
    $text =~ s/ \z//;
    return $text;
}

# Antwortdaten fremder Geraete sind nicht vertrauenswuerdig und werden auf das Dienstschema reduziert.
sub FHEMCMS_NetworkProbeService {
    my ($raw, $ip) = @_;
    return undef if (ref($raw) ne 'HASH');
    my $parts = FHEMCMS_NetworkProbeUrlParts($raw->{url}, $ip);
    return undef if (!defined($parts));
    my $origin = "$parts->{scheme}://$ip:$parts->{port}";
    my $name = FHEMCMS_NetworkProbeText($raw->{name}, 64);
    $name = uc($parts->{scheme}) . " ($parts->{port})" if ($name eq '');
    my $embeddable = $raw->{embeddable};
    $embeddable = ${$embeddable} if (ref($embeddable) eq 'SCALAR');
    my $service = {
        name => $name,
        url => $origin . $parts->{path},
        appType => (defined($raw->{appType}) && !ref($raw->{appType})
            && $raw->{appType} =~ /\A[a-z0-9_-]{1,32}\z/) ? $raw->{appType} : 'web',
        embeddable => $embeddable ? JSON::PP::true : JSON::PP::false,
    };
    my $server = FHEMCMS_NetworkProbeText($raw->{serverSoftware}, 40);
    $service->{serverSoftware} = $server if ($server ne '');
    my $favicon = $raw->{faviconUrl};
    $service->{faviconUrl} = $favicon
        if (defined($favicon) && !ref($favicon) && length($favicon) <= 512
            && $favicon =~ /\A\Q$origin\E\/[\x21-\x7e]*\z/ && $favicon !~ /["'<>\\`#]/);
    return $service;
}

sub FHEMCMS_NetworkProbeWorker {
    my ($arg) = @_;
    my $json = JSON::PP->new->utf8->canonical;
    my $request = eval { $json->decode(decode_base64($arg // '')) };
    return encode_base64($json->encode({}), '')
        if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{name})
            || ($request->{token} // '') !~ /\A[0-9a-f]{64}\z/
            || ref($request->{mac}) || ($request->{mac} // '') !~ $FHEMCMS_NETWORK_MAC);
    my %reply = (name => $request->{name}, token => $request->{token}, mac => uc($request->{mac}));
    my ($targets, $targetError) = FHEMCMS_NetworkProbeTargets($request->{ip},
        (ref($request->{ports}) eq 'ARRAY' && !@{$request->{ports}}) ? undef : $request->{ports}, $request->{url});
    return encode_base64($json->encode({%reply, error => 'invalid'}), '')
        if (defined($targetError)
            || (ref($request->{ports}) eq 'ARRAY' && !@{$request->{ports}} && !defined($request->{url})));

    my $ip = $targets->{ip};
    my @found;
    for my $port (@{$targets->{ports}}) {
        push(@found, FHEMCMS_NetworkProbeGuarded(sub {
            return FHEMCMS::NetworkHttpProbe::probe_http_services($ip, [$port], 1.5);
        }));
    }
    push(@found, FHEMCMS_NetworkProbeGuarded(sub {
        my $service = FHEMCMS::NetworkHttpProbe::probe_single_url($targets->{url}, 1.5);
        return defined($service) ? [$service] : [];
    })) if (defined($targets->{url}));
    my @services = grep { defined($_) } map { FHEMCMS_NetworkProbeService($_, $ip) } @found;
    return encode_base64($json->encode({%reply, ip => $ip, services => \@services}), '');
}

sub FHEMCMS_NetworkServiceKey {
    my ($url, $ip, $hostname) = @_;
    my ($scheme, $host, $port, $path) = ($url // '') =~ m{\A(https?)://([^/:]+)(?::([0-9]{1,5}))?(/[^?#]*)?\z}i;
    return '' if (!defined($scheme));
    ($scheme, $host) = (lc($scheme), lc($host));
    $host = $ip if (defined($hostname) && !ref($hostname) && $hostname ne '' && $host eq lc($hostname));
    $path //= '';
    $path =~ s{/+\z}{};
    return "$scheme://$host:" . (defined($port) ? 0 + $port : $scheme eq 'https' ? 443 : 80) . $path;
}

# Bestehende Eintraege behalten id, name, url und openMode; die Erkennung ergaenzt dort nur Metadaten.
sub FHEMCMS_NetworkProbeMerge {
    my ($device, $found) = @_;
    my @services = map { {%{$_}} } @{ref($device->{services}) eq 'ARRAY' ? $device->{services} : []};
    my %ids = map { $_->{id} => 1 } @services;
    my $added = 0;
    for my $probe (@{$found}) {
        my $key = FHEMCMS_NetworkServiceKey($probe->{url}, $device->{ip}, $device->{hostname});
        my ($target) = grep {
            FHEMCMS_NetworkServiceKey($_->{url}, $device->{ip}, $device->{hostname}) eq $key
        } @services;
        if (!defined($target)) {
            next if (@services >= 32);
            my ($port) = $key =~ m{\Ahttps?://[^/:]+:([0-9]+)};
            my ($id, $suffix) = ("tcp_$port", 1);
            $id = "tcp_${port}_" . ++$suffix while ($ids{$id});
            $ids{$id} = 1;
            $target = {id => $id, name => $probe->{name}, url => $probe->{url}, openMode => 'smart',
                confirmed => JSON::PP::true};
            push(@services, $target);
            $added++;
        }
        for my $field (qw(appType serverSoftware embeddable faviconUrl)) {
            if ($field eq 'appType') {
                my $oldApp = $target->{appType} // 'web';
                my $newApp = $probe->{appType} // 'web';
                if ($newApp eq 'web') {
                    my $oldName = lc($target->{name} // '');
                    my %portOnlyFallback = map { $_ => 1 } qw(grafana prometheus uptimekuma minio traefik);
                    delete($target->{appType}) if ($portOnlyFallback{$oldApp} && $oldName !~ /\b$oldApp\b/);
                } elsif ($oldApp eq 'web' || $oldApp ne $newApp) {
                    $target->{appType} = $newApp;
                }
                next;
            }
            if (defined($probe->{$field})) { $target->{$field} = $probe->{$field}; }
            else { delete($target->{$field}); }
        }
    }
    return (\@services, $added);
}

sub FHEMCMS_NetworkProbeDone {
    my ($encoded) = @_;
    my $result = eval { JSON::PP->new->utf8->decode(decode_base64($encoded // '')) };
    return if ($@ || ref($result) ne 'HASH' || !FHEMCMS_ValidName($result->{name}));
    my $name = $result->{name};
    my $job = $FHEMCMS_NETWORK_PROBE_JOBS{$name};
    return if (ref($job) ne 'HASH' || ($job->{token} // '') ne ($result->{token} // ''));
    my $fail = sub {
        my ($reason) = @_;
        $job->{status} = 'error';
        $job->{error} = $reason;
        Log3($name, 2, "FHEMCMS ($name): Web-UI-Erkennung fehlgeschlagen: $reason");
        return;
    };
    return $fail->('Web-UI-Erkennung lieferte kein gueltiges Ergebnis')
        if (defined($result->{error}) || ref($result->{services}) ne 'ARRAY'
            || @{$result->{services}} > $FHEMCMS_NETWORK_PROBE_MAX_PORTS + 1);

    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return $fail->('CMS-Datenverzeichnis ist nicht verfuegbar') if (defined($dirError));
    my ($data, $readError) = FHEMCMS_NetworkMapLoad($dataDir);
    return $fail->('Vorhandene Netzwerkdaten sind ungueltig') if (defined($readError));
    my $device = $data->{devices}{$job->{mac}};
    return $fail->('Geraet oder IP-Adresse hat sich waehrend der Erkennung geaendert')
        if (ref($device) ne 'HASH' || !defined($device->{ip}) || !defined($result->{ip})
            || ref($result->{ip}) || $device->{ip} ne $result->{ip});
    return $fail->('Web-UI-Erkennung lieferte kein gueltiges Ergebnis')
        if (grep { ref($_) ne 'HASH' || !defined(FHEMCMS_NetworkProbeUrlParts($_->{url}, $device->{ip})) }
            @{$result->{services}});

    my ($merged, $added) = FHEMCMS_NetworkProbeMerge($device, $result->{services});
    my ($services, $serviceError) = FHEMCMS_NetworkServicesValidate($merged);
    return $fail->('Erkannte Dienste sind ungueltig') if (defined($serviceError));
    if (@{$result->{services}}) {
        $device->{services} = $services;
        my $json = JSON::PP->new->utf8->canonical->pretty->encode($data);
        return $fail->('Netzwerkdaten ueberschreiten das Speicherlimit')
            if (length($json) > $FHEMCMS_MAX_CONFIG_BYTES);
        my $writeError = FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'network.json'), $json);
        return $fail->('Netzwerkdaten konnten nicht gespeichert werden') if (defined($writeError));
    }
    $job->{status} = 'done';
    $job->{found} = scalar(@{$result->{services}});
    $job->{added} = $added;
    delete($job->{error});
    Log3($name, 3, "FHEMCMS ($name): Web-UI-Erkennung abgeschlossen: $job->{found} gefunden, $added neu");
    return;
}

sub FHEMCMS_NetworkProbeAbort {
    my ($arg) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($arg // '')) };
    return if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{name}));
    my $job = $FHEMCMS_NETWORK_PROBE_JOBS{$request->{name}};
    return if (ref($job) ne 'HASH' || ($job->{token} // '') ne ($request->{token} // ''));
    $job->{status} = 'error';
    $job->{error} = 'Web-UI-Erkennung hat das Zeitlimit ueberschritten';
    return;
}

1;