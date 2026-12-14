package main;

use strict;
use warnings;
use Encode ();
use File::Basename ();
use File::Spec;
use JSON::PP ();
use POSIX qw(strftime);

our (%defs, %FHEMCMS_NETWORK_OUI_JOBS, %FHEMCMS_NETWORK_OUI_CACHE_INFO, %FHEMCMS_NETWORK_OUI_DOWNLOAD);
our $FHEMCMS_MAX_CONFIG_BYTES;
our $FHEMCMS_NETWORK_OUI_CURATED;
our $FHEMCMS_NETWORK_OUI_URL = 'https://www.wireshark.org/download/automated/data/manuf';
our $FHEMCMS_NETWORK_OUI_TIMEOUT = 30;
our $FHEMCMS_NETWORK_OUI_WORKER_TIMEOUT = 60;
our $FHEMCMS_NETWORK_OUI_MAX_BYTES = 16 * 1024 * 1024;
our $FHEMCMS_NETWORK_OUI_MIN_ENTRIES = 1000;
# Wireshark aktualisiert die Liste woechentlich und bittet darum, sie nicht haeufiger abzurufen.
our $FHEMCMS_NETWORK_OUI_MIN_AGE = 7 * 86400;

my %FHEMCMS_NETWORK_OUI_ROLES = map { $_ => 1 } qw(gateway switch ap server nas iot media camera printer client);

sub FHEMCMS_NetworkOuiPrefix {
    my ($mac) = @_;
    return undef if (!defined($mac) || ref($mac));
    my $hex = uc($mac);
    $hex =~ s/[:.-]//g;
    return undef if ($hex !~ /\A[0-9A-F]{12}\z/);
    return join(':', substr($hex, 0, 2), substr($hex, 2, 2), substr($hex, 4, 2));
}

sub FHEMCMS_NetworkOuiText {
    my ($value) = @_;
    return '' if (!defined($value) || ref($value));
    if ($value !~ /[^\x20-\x7e]/) {
        my $text = $value;
        $text =~ s/\A +//;
        $text = substr($text, 0, 64);
        $text =~ s/ +\z//;
        return $text;
    }
    return FHEMCMS_NetworkProbeText($value, 64);
}

# Kuratierte Liste: einmalig geladen, liefert Hersteller und Rollenvorschlag.
sub FHEMCMS_NetworkOuiCurated {
    return $FHEMCMS_NETWORK_OUI_CURATED if (ref($FHEMCMS_NETWORK_OUI_CURATED) eq 'HASH');
    my %curated;
    my $path = File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'oui_vendors.json');
    if (!-l $path && open(my $in, '<:raw', $path)) {
        local $/;
        my $bytes = <$in>;
        close($in);
        my $parsed = (defined($bytes) && length($bytes) <= 1048576)
            ? eval { JSON::PP->new->utf8->decode($bytes) } : undef;
        for my $key (ref($parsed) eq 'HASH' ? keys %{$parsed} : ()) {
            my $entry = $parsed->{$key};
            my $prefix = uc($key);
            next if ($prefix !~ /\A[0-9A-F]{2}:[0-9A-F]{2}:[0-9A-F]{2}\z/ || ref($entry) ne 'HASH');
            my $vendor = FHEMCMS_NetworkOuiText($entry->{vendor});
            next if ($vendor eq '');
            my $role = $entry->{role};
            $curated{$prefix} = {vendor => $vendor,
                role => (defined($role) && !ref($role) && $FHEMCMS_NETWORK_OUI_ROLES{$role}) ? $role : ''};
        }
    }
    $FHEMCMS_NETWORK_OUI_CURATED = \%curated;
    return $FHEMCMS_NETWORK_OUI_CURATED;
}

sub FHEMCMS_NetworkOuiCachePath {
    my ($dataDir) = @_;
    return File::Spec->catfile($dataDir, 'oui_cache.txt');
}

# Liest nur die angefragten Praefixe aus dem Voll-Cache, ohne ihn dauerhaft im Speicher zu halten.
sub FHEMCMS_NetworkOuiCacheLookup {
    my ($dataDir, $wanted) = @_;
    my %found;
    my $path = FHEMCMS_NetworkOuiCachePath($dataDir);
    return \%found if (ref($wanted) ne 'HASH' || !%{$wanted} || -l $path || !-f $path);
    open(my $in, '<:raw', $path) or return \%found;
    local $/ = "\n";
    while (defined(my $line = <$in>)) {
        next if (length($line) < 10 || substr($line, 8, 1) ne '=' || !$wanted->{substr($line, 0, 8)});
        chomp($line);
        my $vendor = FHEMCMS_NetworkOuiText(substr($line, 9));
        $found{substr($line, 0, 8)} = $vendor if ($vendor ne '');
    }
    close($in);
    return \%found;
}

# Ergaenzt fehlende Hersteller. Eine Rolle wird nur vorgeschlagen, wenn sie leer, unknown, client oder selbst
# ein frueherer Vorschlag ist; roleSource "oui" kennzeichnet sie als unbestaetigt, "manual" schuetzt die Wahl des Nutzers.
sub FHEMCMS_NetworkOuiApply {
    my ($devices, $dataDir) = @_;
    return 0 if (ref($devices) ne 'HASH');
    my $curated = FHEMCMS_NetworkOuiCurated();
    my ($changed, %wanted, @open) = (0);
    for my $mac (keys %{$devices}) {
        my $device = $devices->{$mac};
        my $prefix = FHEMCMS_NetworkOuiPrefix($mac);
        next if (ref($device) ne 'HASH' || !defined($prefix));
        my $hasVendor = defined($device->{vendor}) && !ref($device->{vendor}) && $device->{vendor} =~ /\S/;
        my $hit = $curated->{$prefix};
        if (!$hit) {
            next if ($hasVendor);
            $wanted{$prefix} = 1;
            push(@open, [$device, $prefix]);
            next;
        }
        if (!$hasVendor) {
            $device->{vendor} = $hit->{vendor};
            $changed++;
        }
        my $role = (defined($device->{role}) && !ref($device->{role})) ? $device->{role} : '';
        my $source = (defined($device->{roleSource}) && !ref($device->{roleSource})) ? $device->{roleSource} : '';
        next if ($hit->{role} eq '' || $source eq 'manual');
        if ($role ne $hit->{role} && ($role =~ /\A(?:|unknown|client)\z/ || $source eq 'oui')) {
            @{$device}{qw(role roleSource)} = ($hit->{role}, 'oui');
            $changed++;
        } elsif ($role eq $hit->{role} && $source ne 'oui') {
            $device->{roleSource} = 'oui';
            $changed++;
        }
    }
    if (defined($dataDir) && @open) {
        my $found = FHEMCMS_NetworkOuiCacheLookup($dataDir, \%wanted);
        for my $entry (@open) {
            next if (!defined($found->{$entry->[1]}));
            $entry->[0]{vendor} = $found->{$entry->[1]};
            $changed++;
        }
    }
    return $changed;
}

sub FHEMCMS_NetworkOuiEnrich {
    my ($dataDir) = @_;
    my ($data, $readError) = FHEMCMS_NetworkMapLoad($dataDir);
    return $readError if (defined($readError));
    return undef if (!FHEMCMS_NetworkOuiApply($data->{devices}, $dataDir));
    my $json = JSON::PP->new->utf8->canonical->pretty->encode($data);
    return 'Netzwerkdaten ueberschreiten das Speicherlimit' if (length($json) > $FHEMCMS_MAX_CONFIG_BYTES);
    return FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'network.json'), $json);
}

sub FHEMCMS_NetworkOuiStatus {
    my ($name, $dataDir) = @_;
    my $job = $FHEMCMS_NETWORK_OUI_JOBS{$name};
    my %status = (status => ref($job) eq 'HASH' ? $job->{status} : 'idle', entries => 0,
        curated => scalar(keys %{FHEMCMS_NetworkOuiCurated()}));
    $status{error} = $job->{error} if (ref($job) eq 'HASH' && defined($job->{error}));
    my $path = FHEMCMS_NetworkOuiCachePath($dataDir);
    return \%status if (-l $path || !-f $path);
    my ($size, $mtime) = (stat($path))[7, 9];
    return \%status if (!defined($mtime));
    my $info = $FHEMCMS_NETWORK_OUI_CACHE_INFO{$path};
    if (ref($info) ne 'HASH' || $info->{size} != $size || $info->{mtime} != $mtime) {
        my $entries = 0;
        if (open(my $in, '<:raw', $path)) {
            local $/ = "\n";
            while (defined(my $line = <$in>)) {
                $entries++ if (length($line) >= 10 && substr($line, 8, 1) eq '=');
            }
            close($in);
        }
        $info = $FHEMCMS_NETWORK_OUI_CACHE_INFO{$path} = {size => $size, mtime => $mtime, entries => $entries};
    }
    $status{entries} = $info->{entries};
    $status{updated} = strftime('%Y-%m-%d %H:%M:%S', localtime($mtime));
    return \%status;
}

sub FHEMCMS_NetworkOuiReading {
    my ($hash, $value) = @_;
    readingsSingleUpdate($hash, 'ouiDbStatus', $value, 1)
        if (ref($hash) eq 'HASH' && defined(&readingsSingleUpdate));
    return;
}

sub FHEMCMS_NetworkOuiUpdateStart {
    my ($hash, $name) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name) || ref($hash) ne 'HASH');
    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return $dirError if (defined($dirError));
    my $job = $FHEMCMS_NETWORK_OUI_JOBS{$name};
    return undef if (ref($job) eq 'HASH' && $job->{status} eq 'updating'
        && time() - ($job->{started} // 0) < $FHEMCMS_NETWORK_OUI_TIMEOUT + $FHEMCMS_NETWORK_OUI_WORKER_TIMEOUT + 10);

    my $path = FHEMCMS_NetworkOuiCachePath($dataDir);
    return 'Symlink fuer oui_cache.txt ist nicht erlaubt' if (-l $path);
    my $mtime = -f $path ? (stat($path))[9] : undef;
    if (defined($mtime) && time() - $mtime < $FHEMCMS_NETWORK_OUI_MIN_AGE) {
        my $enrichError = FHEMCMS_NetworkOuiEnrich($dataDir);
        return $enrichError if (defined($enrichError));
        my $entries = FHEMCMS_NetworkOuiStatus($name, $dataDir)->{entries};
        $FHEMCMS_NETWORK_OUI_JOBS{$name} = {status => 'ok'};
        FHEMCMS_NetworkOuiReading($hash, "ok ($entries vendors)");
        return undef;
    }

    return 'Nicht-blockierende HTTP-Abrufe sind nicht verfuegbar' if (!defined(&HttpUtils_NonblockingGet));
    $FHEMCMS_NETWORK_OUI_JOBS{$name} = {status => 'updating', started => time()};
    FHEMCMS_NetworkOuiReading($hash, 'updating');
    HttpUtils_NonblockingGet({
        url => $FHEMCMS_NETWORK_OUI_URL,
        timeout => $FHEMCMS_NETWORK_OUI_TIMEOUT,
        sslargs => {SSL_verify_mode => 1, SSL_verifycn_scheme => 'http'},
        cmsName => $name,
        callback => \&FHEMCMS_NetworkOuiUpdateDone,
    });
    return undef;
}

# Wireshark-manuf: "XX:XX:XX<Leerzeichen><Tab>Kurzname<Tab>Langname"; laengere Bloecke (/28, /36) entfallen.
sub FHEMCMS_NetworkOuiParseManuf {
    my ($data) = @_;
    my %ouis;
    while ($data =~ /^([0-9A-Fa-f]{2}:[0-9A-Fa-f]{2}:[0-9A-Fa-f]{2})[ \t]+([^\t\r\n]+)(?:\t([^\r\n]*))?\r?$/mg) {
        my ($prefix, $short, $long) = (uc($1), $2, $3);
        my $vendor = FHEMCMS_NetworkOuiText($long);
        $vendor = FHEMCMS_NetworkOuiText($short) if ($vendor eq '');
        $ouis{$prefix} = $vendor if ($vendor ne '');
    }
    return \%ouis;
}

sub FHEMCMS_NetworkOuiFail {
    my ($name, $reason) = @_;
    my $job = $FHEMCMS_NETWORK_OUI_JOBS{$name};
    return if (ref($job) ne 'HASH');
    $job->{status} = 'error';
    $job->{error} = $reason;
    FHEMCMS_NetworkOuiReading($defs{$name}, "error: $reason");
    Log3($name, 2, "FHEMCMS ($name): Hersteller-Datenbank nicht aktualisiert: $reason");
    return;
}

sub FHEMCMS_NetworkOuiUpdateDone {
    my ($param, $err, $data) = @_;
    my $name = ref($param) eq 'HASH' ? $param->{cmsName} : undef;
    return if (!FHEMCMS_ValidName($name));
    my $job = $FHEMCMS_NETWORK_OUI_JOBS{$name};
    my $hash = $defs{$name};
    return if (ref($job) ne 'HASH' || $job->{status} ne 'updating'
        || ref($hash) ne 'HASH' || ($hash->{TYPE} // '') ne 'FHEMCMS');
    if (defined($err) && $err ne '') {
        my $detail = substr($err, 0, 160);
        $detail =~ s/[\x00-\x1f\x7f]/ /g;
        Log3($name, 4, "FHEMCMS ($name): Hersteller-Datenbank: $detail");
        return FHEMCMS_NetworkOuiFail($name, 'Download fehlgeschlagen');
    }
    my $code = $param->{code} // 200;
    return FHEMCMS_NetworkOuiFail($name,
        'Server lieferte keinen Erfolg (HTTP ' . ($code =~ /\A[0-9]{3}\z/ ? $code : '?') . ')')
        if ($code !~ /\A200\z/);
    return FHEMCMS_NetworkOuiFail($name, 'Antwort ist leer oder zu gross')
        if (!defined($data) || $data eq '' || length($data) > $FHEMCMS_NETWORK_OUI_MAX_BYTES);
    return FHEMCMS_NetworkOuiFail($name, 'Asynchrone Verarbeitung ist nicht verfuegbar') if (!defined(&BlockingCall));

    # Der Kindprozess erbt die Antwort beim Fork; rund 40000 Zeilen werden nicht im FHEM-Hauptprozess geparst.
    $FHEMCMS_NETWORK_OUI_DOWNLOAD{$name} = $data;
    my $started = eval {
        BlockingCall('FHEMCMS_NetworkOuiWorker', $name, 'FHEMCMS_NetworkOuiWorkerDone',
            $FHEMCMS_NETWORK_OUI_WORKER_TIMEOUT, 'FHEMCMS_NetworkOuiWorkerAbort', $name);
    };
    delete($FHEMCMS_NETWORK_OUI_DOWNLOAD{$name});
    return FHEMCMS_NetworkOuiFail($name, 'Verarbeitung konnte nicht gestartet werden')
        if ($@ || ref($started) ne 'HASH' || !defined($started->{pid}) || $started->{pid} !~ /\A-?\d+\z/);
    return;
}

sub FHEMCMS_NetworkOuiWorker {
    my ($name) = @_;
    return 'invalid' if (!FHEMCMS_ValidName($name));
    my $data = delete($FHEMCMS_NETWORK_OUI_DOWNLOAD{$name});
    return "$name|invalid" if (!defined($data));
    my $ouis = FHEMCMS_NetworkOuiParseManuf($data);
    my $count = scalar(keys %{$ouis});
    return "$name|format" if ($count < $FHEMCMS_NETWORK_OUI_MIN_ENTRIES);
    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return "$name|dir" if (defined($dirError));
    my $path = FHEMCMS_NetworkOuiCachePath($dataDir);
    my $bytes = Encode::encode('UTF-8', join('', map { "$_=$ouis->{$_}\n" } sort keys %{$ouis}));
    return "$name|write" if (-l $path || defined(FHEMCMS_WizardAtomicWrite($path, $bytes)));
    return "$name|ok|$count";
}

sub FHEMCMS_NetworkOuiWorkerDone {
    my ($result) = @_;
    my ($name, $state, $count) = ($result // '')
        =~ /\A([A-Za-z0-9_.-]{1,128})\|(ok|invalid|format|dir|write)(?:\|([0-9]{1,7}))?\z/;
    return if (!defined($state) || !FHEMCMS_ValidName($name));
    my $job = $FHEMCMS_NETWORK_OUI_JOBS{$name};
    return if (ref($job) ne 'HASH' || $job->{status} ne 'updating' || ref($defs{$name}) ne 'HASH');
    my %errors = (invalid => 'Verarbeitung lieferte kein Ergebnis',
        format => 'Antwort enthaelt keine gueltige Herstellerliste',
        dir => 'CMS-Datenverzeichnis ist nicht verfuegbar', write => 'Cache konnte nicht gespeichert werden');
    return FHEMCMS_NetworkOuiFail($name, $errors{$state}) if ($state ne 'ok' || !defined($count));
    my ($dirError, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return FHEMCMS_NetworkOuiFail($name, $errors{dir}) if (defined($dirError));
    return FHEMCMS_NetworkOuiFail($name, 'Vorhandene Geraete konnten nicht ergaenzt werden')
        if (defined(FHEMCMS_NetworkOuiEnrich($dataDir)));
    $job->{status} = 'ok';
    delete($job->{error});
    FHEMCMS_NetworkOuiReading($defs{$name}, "ok ($count vendors)");
    Log3($name, 3, "FHEMCMS ($name): Hersteller-Datenbank aktualisiert: $count Eintraege");
    return;
}

sub FHEMCMS_NetworkOuiWorkerAbort {
    my ($name) = @_;
    return if (!FHEMCMS_ValidName($name));
    my $job = $FHEMCMS_NETWORK_OUI_JOBS{$name};
    FHEMCMS_NetworkOuiFail($name, 'Verarbeitung hat das Zeitlimit ueberschritten')
        if (ref($job) eq 'HASH' && $job->{status} eq 'updating');
    return;
}

sub FHEMCMS_NetworkOuiCancel {
    my ($hash) = @_;
    delete($FHEMCMS_NETWORK_OUI_JOBS{$hash->{NAME} // ''}) if (ref($hash) eq 'HASH');
    return;
}

1;
