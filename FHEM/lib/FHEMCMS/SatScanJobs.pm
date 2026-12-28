package main;

use strict;
use warnings;
use File::Basename ();
use File::Spec ();
use File::Temp ();
use JSON::PP ();
use MIME::Base64 qw(encode_base64 decode_base64);
use POSIX ();
use Time::HiRes ();

my $moduleDir = File::Basename::dirname(File::Spec->rel2abs(__FILE__));
require File::Spec->catfile($moduleDir, 'SatScan.pm');
require File::Spec->catfile($moduleDir, 'SatRtsp.pm');
require File::Spec->catfile($moduleDir, 'SatHttp.pm');

our (%defs, %attr, %FW_webArgs, @FW_httpheader, $FW_chash, $FW_wname, %FHEMCMS_SAT_SCAN_JOBS);
our $FHEMCMS_SAT_SCAN_SEQUENCE;
$FHEMCMS_SAT_SCAN_SEQUENCE //= 0;

sub FHEMCMS_SatScanStart {
    my ($cms, $widget, $host, $positions, $persist, $sourceValue, $includeData) = @_;
    return 'Ungueltiges CMS-Device' if (!FHEMCMS_ValidName($cms)
        || ref($defs{$cms}) ne 'HASH' || ($defs{$cms}{TYPE} // '') ne 'FHEMCMS');
    return 'Ungueltige Widget-ID' if (!defined($widget) || ref($widget)
        || $widget !~ /\A[A-Za-z0-9_-]{1,64}\z/);
    return 'Ungueltige private SAT>IP-Adresse' if (!FHEMCMS_NetworkProbePrivateIp($host));
    return 'Asynchroner SAT>IP-Suchlauf ist nicht verfuegbar' if (!defined(&BlockingCall));
    my ($sources, $sourceError) = FHEMCMS::SatScan::sources($sourceValue);
    return $sourceError if (defined($sourceError));
    my ($scan, $error) = FHEMCMS::SatScan::new($positions, $sources);
    return $error if (defined($error));
    for my $name (keys %FHEMCMS_SAT_SCAN_JOBS) {
        my $existing = $FHEMCMS_SAT_SCAN_JOBS{$name};
        next if (($existing->{status} // '') =~ /\A(?:running|cancelling)\z/
            || Time::HiRes::time() - $existing->{started} <= 600);
        delete($FHEMCMS_SAT_SCAN_JOBS{$name});
    }
    my $old = $FHEMCMS_SAT_SCAN_JOBS{$cms};
    return 'SAT>IP-Suchlauf laeuft bereits'
        if ($old && ($old->{status} // '') =~ /\A(?:running|cancelling)\z/);
    return 'Zu viele SAT>IP-Suchlaufauftraege'
        if (!$old && keys(%FHEMCMS_SAT_SCAN_JOBS) >= 16);
    my $token = sha256_hex(join("\0", $cms, $widget, $$,
        ++$FHEMCMS_SAT_SCAN_SEQUENCE, Time::HiRes::time()));
    my ($cancelHandle, $cancelPath) = eval { File::Temp::tempfile('fhemcms-sat-XXXXXXXX',
        TMPDIR => 1, UNLINK => 0) };
    return 'SAT>IP-Abbruchdatei konnte nicht angelegt werden'
        if ($@ || !$cancelHandle || !defined($cancelPath));
    binmode($cancelHandle, ':raw');
    my $job = {cms => $cms, widget => $widget, host => $host, token => $token,
        status => 'running', started => Time::HiRes::time(), scan => $scan,
        cancelHandle => $cancelHandle, cancelPath => $cancelPath, persist => $persist,
        sources => $sourceValue // '1,2', includeData => $includeData ? JSON::PP::true : JSON::PP::false};
    $FHEMCMS_SAT_SCAN_JOBS{$cms} = $job;
    FHEMCMS_SatScanNext($job);
    return ($job->{status} eq 'error' ? $job->{error} : undef);
}

sub FHEMCMS_SatScanWidget {
    my ($cms, $widgetId) = @_;
    return (undef, undef, 'Ungueltige Widget-ID') if (!defined($widgetId) || ref($widgetId)
        || $widgetId !~ /\A[A-Za-z0-9_-]{1,64}\z/);
    my ($dirError, $dir) = FHEMCMS_CreateDataDir($cms, 1);
    return (undef, undef, $dirError) if (defined($dirError));
    my ($state, $error) = FHEMCMS_ReadVersion5State($dir, 1);
    return (undef, undef, $error) if (defined($error));
    my $config = $state->{draft} // $state->{live};
    my @matches = grep { ref($_) eq 'HASH' && ($_->{id} // '') eq $widgetId
        && ($_->{type} // '') eq 'sat-receiver' && ($_->{sourceType} // '') eq 'satip' }
        map { ref($_->{widgets}) eq 'ARRAY' ? @{$_->{widgets}} : () } @{$config->{pages}};
    return (undef, undef, 'Gespeichertes SAT>IP-Widget nicht gefunden') if (@matches != 1);
    return ($matches[0], $dir, undef);
}

sub FHEMCMS_SatScanSave {
    my ($job) = @_;
    my ($widget, $dir, $error) = FHEMCMS_SatScanWidget($job->{cms}, $job->{widget});
    return $error if (defined($error));
    return 'Receiver wurde waehrend des Suchlaufs geaendert' if ($widget->{satipHost} ne $job->{host});
    my @channels = map { my $channel = $job->{scan}{channels}{$_};
        +{%{$channel}, satellite => sprintf('%.1fE', $channel->{position} / 10)}
    } sort keys %{$job->{scan}{channels}};
    my $result = {scannedAt => POSIX::strftime('%Y-%m-%dT%H:%M:%SZ', gmtime()),
        source => {type => 'satip', host => $job->{host}},
        sources => $job->{sources},
        includeData => $job->{includeData},
        satellites => [sort { $a <=> $b } keys %{$job->{scan}{positions}}],
        tvCount => scalar(grep { $_->{kind} eq 'tv' } @channels),
        radioCount => scalar(grep { $_->{kind} eq 'radio' } @channels),
        channels => \@channels};
    my $json = JSON::PP->new->utf8->canonical->encode($result);
    return 'SAT>IP-Senderliste ist zu gross' if (length($json) > 1048576);
    my $path = File::Spec->catfile($dir, "sat-channels-$job->{widget}-$job->{token}.json");
    return 'SAT>IP-Senderliste existiert bereits' if (-e $path || -l $path);
    $error = FHEMCMS_WizardAtomicWrite($path, $json);
    return $error if (defined($error));
    $error = FHEMCMS_SatCatalogSave($dir, $job->{host}, $job->{token}, $result);
    return $error if (defined($error));
    $job->{result} = {map { $_ => $result->{$_} } qw(scannedAt tvCount radioCount)};
    $job->{result}{scanRef} = $job->{token};
    return undef;
}

sub FHEMCMS_SatScanSavedSummary {
    my ($dir, $widget) = @_;
    my ($data, $error) = FHEMCMS_SatScanReadSaved($dir, $widget);
    return (undef, $error) if (defined($error) || !defined($data));
    return ({scanRef => $widget->{satipScan}, map { $_ => $data->{$_} } qw(scannedAt tvCount radioCount)}, undef);
}

sub FHEMCMS_SatCatalogDir {
    my ($cmsDir, $create) = @_;
    # The shared namespace must not be mistaken for a CMS device by cleanup.
    my $dir = File::Spec->catdir(File::Basename::dirname($cmsDir), '@sat-receivers');
    return (undef, 'SAT>IP-Katalog darf kein Symlink sein') if (-l $dir);
    if ($create && !-d $dir) {
        return (undef, "SAT>IP-Katalog konnte nicht angelegt werden: $!") if (!mkdir($dir, 0750));
    }
    return ($dir, undef);
}

sub FHEMCMS_SatCatalogSave {
    my ($cmsDir, $host, $ref, $data) = @_;
    my ($dir, $error) = FHEMCMS_SatCatalogDir($cmsDir, 1);
    return $error if (defined($error));
    my $path = File::Spec->catfile($dir, sha256_hex($host) . "-$ref.json");
    return 'SAT>IP-Profil darf kein Symlink sein' if (-l $path);
    my $json = JSON::PP->new->utf8->canonical->encode($data);
    return 'SAT>IP-Profil ist zu gross' if (length($json) > 1048576);
    if (-e $path) {
        my ($old, $readError) = FHEMCMS_ReadFile($path);
        return $readError if (defined($readError));
        return $old eq $json ? undef : 'SAT>IP-Profilversion existiert mit anderen Daten';
    }
    opendir(my $handle, $dir) or return "SAT>IP-Katalog konnte nicht gelesen werden: $!";
    my $prefix = sha256_hex($host);
    my @existing = grep { /\A\Q$prefix\E-[0-9a-f]{64}\.json\z/ } readdir($handle);
    closedir($handle) or return "SAT>IP-Katalog konnte nicht geschlossen werden: $!";
    return 'Zu viele SAT>IP-Profilversionen' if (@existing >= 256);
    return FHEMCMS_WizardAtomicWrite($path, $json);
}

sub FHEMCMS_SatCatalogRead {
    my ($cmsDir, $host, $ref) = @_;
    return (undef, 'Ungueltige SAT>IP-Profilkennung') if (!defined($ref) || ref($ref)
        || $ref !~ /\A[0-9a-f]{64}\z/);
    my ($dir, $error) = FHEMCMS_SatCatalogDir($cmsDir, 0);
    return (undef, $error) if (defined($error));
    my $path = File::Spec->catfile($dir, sha256_hex($host) . "-$ref.json");
    return (undef, 'SAT>IP-Profil darf kein Symlink sein') if (-l $path);
    my ($text, $readError) = FHEMCMS_ReadFile($path);
    return (undef, $readError) if (defined($readError));
    return (undef, 'SAT>IP-Profil ist zu gross') if (length($text) > 1048576);
    my $data = eval { JSON::PP->new->utf8->decode($text) };
    return (undef, 'Ungueltiges SAT>IP-Profil') if ($@ || ref($data) ne 'HASH'
        || ref($data->{source}) ne 'HASH' || ($data->{source}{host} // '') ne $host
        || ($data->{source}{type} // '') ne 'satip' || ref($data->{channels}) ne 'ARRAY'
        || @{$data->{channels}} > 10000 || ref($data->{satellites}) ne 'ARRAY'
        || !@{$data->{satellites}} || @{$data->{satellites}} > 3
        || grep { !defined($_) || ref($_) || $_ !~ /\A(?:192|130|282)\z/ } @{$data->{satellites}});
    my (undef, $sourceError) = FHEMCMS::SatScan::sources($data->{sources});
    return (undef, $sourceError) if (defined($sourceError));
    return (undef, 'Ungueltige Datendienstoption im SAT>IP-Profil') if (exists($data->{includeData})
        && !JSON::PP::is_bool($data->{includeData}));
    my (undef, $selectionError) = FHEMCMS::SatScan::new($data->{satellites}, [1]);
    return (undef, $selectionError) if (defined($selectionError));
    return (undef, 'Ungueltiger SAT>IP-Profiltyp') if (exists($data->{settingsOnly})
        && (!defined($data->{settingsOnly}) || ref($data->{settingsOnly})
            || $data->{settingsOnly} !~ /\A[01]\z/
            || $data->{settingsOnly} && (@{$data->{channels}} || $data->{tvCount} || $data->{radioCount})));
    return (undef, 'Ungueltige SAT>IP-Profilzusammenfassung')
        if (!defined($data->{scannedAt}) || ref($data->{scannedAt})
            || $data->{scannedAt} !~ /\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\z/
            || grep { !defined($data->{$_}) || ref($data->{$_}) || $data->{$_} !~ /\A[0-9]{1,6}\z/ }
                qw(tvCount radioCount));
    for my $channel (@{$data->{channels}}) {
        return (undef, 'Ungueltiger Sender im SAT>IP-Profil') if (ref($channel) ne 'HASH'
            || !defined($channel->{name}) || ref($channel->{name}) || $channel->{name} !~ /\S/
            || length($channel->{name}) > 256 || $channel->{name} =~ /[\x00-\x1f\x7f]/
            || !defined($channel->{kind}) || ref($channel->{kind}) || $channel->{kind} !~ /\A(?:tv|radio|data)\z/
            || !defined($channel->{position}) || ref($channel->{position})
            || $channel->{position} !~ /\A(?:192|130|282)\z/
            || !FHEMCMS_SatIPHttpSource($host, $channel, 0));
        my $metadataError = FHEMCMS::SatPsi::metadata_error($channel);
        return (undef, $metadataError) if (defined($metadataError));
    }
    return (undef, 'SAT>IP-Profilzaehler passen nicht zur Senderliste')
        if ($data->{tvCount} != grep({ $_->{kind} eq 'tv' } @{$data->{channels}})
            || $data->{radioCount} != grep({ $_->{kind} eq 'radio' } @{$data->{channels}}));
    return ($data, undef);
}

sub FHEMCMS_SatCatalogList {
    my ($cmsDir, $host) = @_;
    my ($dir, $error) = FHEMCMS_SatCatalogDir($cmsDir, 0);
    return (undef, $error) if (defined($error));
    return ([], undef) if (!-e $dir);
    opendir(my $handle, $dir) or return (undef, "SAT>IP-Katalog konnte nicht gelesen werden: $!");
    my $prefix = sha256_hex($host);
    my @refs = sort map { /\A\Q$prefix\E-([0-9a-f]{64})\.json\z/ ? $1 : () } readdir($handle);
    closedir($handle) or return (undef, "SAT>IP-Katalog konnte nicht geschlossen werden: $!");
    return (undef, 'Zu viele SAT>IP-Profilversionen') if (@refs > 256);
    my @items;
    for my $ref (@refs) {
        my ($data, $readError) = FHEMCMS_SatCatalogRead($cmsDir, $host, $ref);
        return (undef, $readError) if (defined($readError));
        push(@items, {scanRef => $ref, (map { $_ => $data->{$_} }
            qw(scannedAt tvCount radioCount sources satellites)), includeData => $data->{includeData} // JSON::PP::false,
            settingsOnly => $data->{settingsOnly} ? 1 : 0});
    }
    return ([sort { $b->{scannedAt} cmp $a->{scannedAt} || $a->{scanRef} cmp $b->{scanRef} } @items], undef);
}

sub FHEMCMS_SatScanReadSaved {
    my ($dir, $widget) = @_;
    my $ref = $widget->{satipScan};
    return (undef, undef) if (!defined($ref));
    return (undef, 'Ungueltige SAT>IP-Suchlaufkennung') if (ref($ref) || $ref !~ /\A[0-9a-f]{64}\z/);
    my $path = File::Spec->catfile($dir, "sat-channels-$widget->{id}-$ref.json");
    return (undef, 'SAT>IP-Senderliste darf kein Symlink sein') if (-l $path);
    my ($text, $error) = FHEMCMS_ReadFile($path);
    return (undef, $error) if (defined($error));
    my $data = eval { JSON::PP->new->utf8->decode($text) };
    return (undef, 'Ungueltige SAT>IP-Senderliste') if ($@ || ref($data) ne 'HASH'
        || ref($data->{source}) ne 'HASH' || ($data->{source}{type} // '') ne 'satip'
        || ($data->{source}{host} // '') ne $widget->{satipHost}
        || !defined($data->{scannedAt}) || ref($data->{scannedAt})
        || $data->{scannedAt} !~ /\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\z/
        || ref($data->{channels}) ne 'ARRAY'
        || grep { !defined($data->{$_}) || ref($data->{$_}) || $data->{$_} !~ /\A[0-9]{1,6}\z/ }
            qw(tvCount radioCount));
    return (undef, 'SAT>IP-Senderliste ist zu gross') if (@{$data->{channels}} > 10000);
    return ($data, undef);
}

sub FHEMCMS_SatLiveChannels {
    my ($cms, $widgetId) = @_;
    return (undef, undef, 'Ungueltige Widget-ID') if (!defined($widgetId) || ref($widgetId)
        || $widgetId !~ /\A[A-Za-z0-9_-]{1,64}\z/);
    my ($dirError, $dir) = FHEMCMS_CreateDataDir($cms, 1);
    return (undef, undef, $dirError) if (defined($dirError));
    my ($state, $error) = FHEMCMS_ReadVersion5State($dir, 1);
    return (undef, undef, $error) if (defined($error));
    return (undef, undef, 'Live-Konfiguration fehlt') if (ref($state->{live}{pages}) ne 'ARRAY');
    my @widgets = grep { ref($_) eq 'HASH' && ($_->{id} // '') eq $widgetId
        && ($_->{type} // '') eq 'sat-receiver' && ($_->{sourceType} // '') eq 'satip' }
        map { ref($_->{widgets}) eq 'ARRAY' ? @{$_->{widgets}} : () } @{$state->{live}{pages}};
    return (undef, undef, 'Veroeffentlichtes SAT>IP-Widget fehlt') if (@widgets != 1);
    my ($data, $readError) = FHEMCMS_SatScanReadSaved($dir, $widgets[0]);
    return (undef, undef, $readError // 'Keine Senderliste veroeffentlicht') if (!$data);
    return ($widgets[0], $data->{channels}, undef, $dir);
}

sub FHEMCMS_SatScanEndpoint {
    my ($path) = @_;
    my ($rawPath) = defined($path) && !ref($path) ? split(/\?/, $path, 2) : ('');
    my ($method) = split(/\s+/, $FW_httpheader[0] // '');
    my ($cms, $widgetId, $op) = @FW_webArgs{qw(cms widget op)};
    my $result;
    if ($rawPath ne '/fhemcms-sat-scan' || !FHEMCMS_ValidName($cms)
        || ref($defs{$cms}) ne 'HASH' || ($defs{$cms}{TYPE} // '') ne 'FHEMCMS'
        || !Authorized($FW_chash, 'cmd', 'get') || !Authorized($FW_chash, 'devicename', $cms)) {
        $result = {error => 'Zugriff verweigert oder ungueltiger SAT>IP-Pfad'};
    } else {
        my ($widget, $dir, $error) = FHEMCMS_SatScanWidget($cms, $widgetId);
        if ($method eq 'GET' && defined($op) && ($op eq 'channels' || $op eq 'export')) {
            my ($live, $channels, $channelError, $liveDir) = FHEMCMS_SatLiveChannels($cms, $widgetId);
            my @list;
            my $lastChannel;
            if (!defined($channelError)) {
                for my $i (0 .. $#{$channels}) {
                    my $channel = $channels->[$i];
                    if (ref($channel) ne 'HASH' || !defined($channel->{name}) || ref($channel->{name})
                        || $channel->{name} !~ /\S/ || length($channel->{name}) > 256
                        || $channel->{name} =~ /[\x00-\x1f\x7f]/
                        || !defined($channel->{kind}) || ref($channel->{kind})
                        || $channel->{kind} !~ /\A(?:tv|radio|data)\z/) {
                        $channelError = 'Ungueltiger Sender in SAT>IP-Senderliste';
                        last;
                    }
                    my $satellite = defined($channel->{position}) && !ref($channel->{position})
                        && $channel->{position} =~ /\A(?:192|130|282)\z/
                        ? sprintf('%.1fE', $channel->{position} / 10) : undef;
                    if (defined($satellite) && (!defined($channel->{src}) || ref($channel->{src})
                        || $channel->{src} !~ /\A[1-4]\z/)) {
                        $channelError = 'Ungueltige DiSEqC-Quelle in Senderliste'; last;
                    }
                    $channelError = FHEMCMS::SatPsi::metadata_error($channel);
                    last if (defined($channelError));
                    if ($op eq 'export') {
                        my $source = FHEMCMS_SatIPHttpSource($live->{satipHost}, $channel, 0, undef, 1);
                        if (!$source || !defined($satellite)) {
                            $channelError = 'Ungueltige SAT>IP-Exportdaten'; last;
                        }
                        push(@list, {%{$channel}, satellite => $satellite,
                            service_id => 0 + $channel->{serviceId}, type => $channel->{kind},
                            encrypted => $channel->{encrypted},
                            ($channel->{kind} ne 'data' ? (quality => $channel->{quality}) : ()),
                            stream_url => "http://$source->{host}:$source->{port}/$source->{reference}"});
                    } else {
                        push(@list, {id => "$i", name => $channel->{name}, kind => $channel->{kind},
                            type => $channel->{kind},
                            (exists($channel->{quality}) ? (quality => $channel->{quality}) : ()),
                            (exists($channel->{encrypted}) ? (encrypted => $channel->{encrypted}) : ()),
                            (defined($satellite) ? (satellite => $satellite, src => 0 + $channel->{src}) : ())});
                    }
                }
                my $path = File::Spec->catfile($liveDir, "sat-last-channel-$widgetId.json");
                if ($op eq 'channels' && !defined($channelError) && (-e $path || -l $path)) {
                    my ($text, $readError) = -l $path ? (undef, 'Letzter SAT>IP-Sender darf kein Symlink sein')
                        : FHEMCMS_ReadFile($path);
                    my $saved = !defined($readError) ? eval { JSON::PP->new->utf8->decode($text) } : undef;
                    $channelError = $readError // ($@ || ref($saved) ne 'HASH'
                        || !defined($saved->{key}) || ref($saved->{key}) || length($saved->{key}) > 128
                        || !defined($saved->{host}) || ref($saved->{host})
                        ? 'Ungueltiger gespeicherter SAT>IP-Sender' : undef);
                    if (!defined($channelError) && $saved->{host} eq $live->{satipHost}) {
                        for my $i (0 .. $#{$channels}) {
                            my $key = join(':', map { $channels->[$i]{$_} // '' } qw(src position freq pol serviceId));
                            $lastChannel = "$i" if ($key eq $saved->{key});
                        }
                    }
                }
            }
            $result = defined($channelError) ? {error => $channelError}
                : {status => 'done', channels => \@list, (defined($lastChannel) ? (lastChannel => $lastChannel) : ())};
        }
        elsif (defined($error)) {
            $result = {error => $error};
        } elsif ($method eq 'GET' && defined($op) && $op eq 'profiles') {
            my ($items, $readError) = FHEMCMS_SatCatalogList($dir, $widget->{satipHost});
            $result = defined($readError) ? {error => $readError} : {status => 'done', items => $items};
        } elsif ($method eq 'POST' && defined($op)
            && $op =~ /\A(?:start|cancel|remember|share|adopt|settings)\z/) {
            my $expected = $defs{$FW_wname}{CSRFTOKEN};
            my $disabled = ($attr{$FW_wname}{csrfToken} // '') eq 'none';
            if (!Authorized($FW_chash, 'cmd', 'set') || (!$disabled
                && (!defined($expected) || $expected eq '' || ($FW_webArgs{fwcsrf} // '') ne $expected))) {
                $result = {error => 'POST mit gueltigem FHEMWEB-CSRF-Token und set-Berechtigung erforderlich'};
            } elsif ($op eq 'settings') {
                my $sources = $widget->{satipSources} // '1,2';
                my $satellites = $widget->{satipSatellites} // [192];
                my (undef, $sourceError) = FHEMCMS::SatScan::sources($sources);
                my (undef, $selectionError) = FHEMCMS::SatScan::new($satellites, [1]);
                $error = $sourceError // $selectionError;
                if (!defined($error)) {
                    my $data = {source => {type => 'satip', host => $widget->{satipHost}},
                        scannedAt => POSIX::strftime('%Y-%m-%dT%H:%M:%SZ', gmtime()),
                        sources => $sources, satellites => $satellites,
                        includeData => $widget->{satipIncludeData} // JSON::PP::false,
                        settingsOnly => 1, tvCount => 0, radioCount => 0, channels => []};
                    my $ref = sha256_hex(JSON::PP->new->utf8->canonical->encode($data));
                    $error = FHEMCMS_SatCatalogSave($dir, $widget->{satipHost}, $ref, $data);
                }
                $result = defined($error) ? {error => $error} : {status => 'done'};
            } elsif ($op eq 'share' || $op eq 'adopt') {
                my $ref = $op eq 'share' ? $widget->{satipScan} : $FW_webArgs{scanRef};
                my ($data, $readError) = $op eq 'share'
                    ? FHEMCMS_SatScanReadSaved($dir, $widget)
                    : FHEMCMS_SatCatalogRead($dir, $widget->{satipHost}, $ref);
                $error = $readError // (!$data ? 'Keine Senderliste gespeichert' : undef);
                if (!defined($error)) {
                    if ($op eq 'share') {
                        if (!defined($data->{sources})) {
                            my %sources = map { $_->{src} => 1 } @{$data->{channels}};
                            $data->{sources} = $widget->{satipSources} // (join(',', sort keys %sources) || '1,2');
                            my (undef, $sourceError) = FHEMCMS::SatScan::sources($data->{sources});
                            $error = $sourceError;
                            $ref = sha256_hex(JSON::PP->new->utf8->canonical->encode($data));
                        }
                        $error //= FHEMCMS_SatCatalogSave($dir, $widget->{satipHost}, $ref, $data);
                    } elsif (!$data->{settingsOnly}) {
                        my $path = File::Spec->catfile($dir, "sat-channels-$widgetId-$ref.json");
                        $error = -l $path ? 'SAT>IP-Senderliste darf kein Symlink sein' : undef;
                        if (!defined($error)) {
                            my $json = JSON::PP->new->utf8->canonical->encode($data);
                            if (-e $path) {
                                my ($old, $oldError) = FHEMCMS_ReadFile($path);
                                $error = $oldError // ($old eq $json ? undef : 'Senderlistenversion existiert mit anderen Daten');
                            } else {
                                $error = FHEMCMS_WizardAtomicWrite($path, $json);
                            }
                        }
                    }
                }
                $result = defined($error) ? {error => $error} : {status => 'done',
                    result => {scanRef => $ref, (map { $_ => $data->{$_} }
                        qw(scannedAt tvCount radioCount sources satellites)),
                        includeData => $data->{includeData} // JSON::PP::false,
                        settingsOnly => $data->{settingsOnly} ? 1 : 0}};
            } elsif ($op eq 'remember') {
                my ($live, $channels, $readError) = FHEMCMS_SatLiveChannels($cms, $widgetId);
                my $channel = $FW_webArgs{channel};
                $error = $readError;
                $error //= 'Ungueltiger zuletzt gespielter SAT>IP-Sender' if (!defined($channel) || ref($channel)
                    || $channel !~ /\A(?:0|[1-9][0-9]{0,4})\z/
                    || defined($channels) && $channel >= @{$channels}
                    || !defined($FW_webArgs{scanRef}) || ref($FW_webArgs{scanRef})
                    || defined($live) && $FW_webArgs{scanRef} ne ($live->{satipScan} // ''));
                if (!defined($error)) {
                    my $path = File::Spec->catfile($dir, "sat-last-channel-$widgetId.json");
                    $error = -l $path ? 'Letzter SAT>IP-Sender darf kein Symlink sein'
                        : FHEMCMS_WizardAtomicWrite($path, JSON::PP->new->utf8->canonical->encode({
                            host => $live->{satipHost},
                            key => join(':', map { $channels->[$channel]{$_} // '' } qw(src position freq pol serviceId))}));
                }
                $result = defined($error) ? {error => $error} : {status => 'done'};
            } elsif ($op eq 'start') {
                my $positions = $FW_webArgs{positions};
                my @positions = defined($positions) && !ref($positions) ? split(/,/, $positions, -1) : ();
                my (undef, $capError) = FHEMCMS_SatCapabilities($widget->{satipCap});
                $error = defined($capError) ? $capError : $widget->{satipCap} !~ /(?:^|,)\s*DVBS2?-[1-9]/
                    ? 'Nur DVB-S/S2-Suchlaeufe werden unterstuetzt'
                    : FHEMCMS_SatScanStart($cms, $widgetId, $widget->{satipHost}, \@positions, 1,
                        $widget->{satipSources}, $widget->{satipIncludeData});
                $result = defined($error) ? {error => $error}
                    : {status => 'running', job => $FHEMCMS_SAT_SCAN_JOBS{$cms}{token}};
            } else {
                my $job = $FHEMCMS_SAT_SCAN_JOBS{$cms};
                $error = !$job || $job->{widget} ne $widgetId
                    || !defined($FW_webArgs{job}) || ref($FW_webArgs{job})
                    || $FW_webArgs{job} ne $job->{token} ? 'Kein passender SAT>IP-Suchlauf aktiv'
                    : FHEMCMS_SatScanCancel($cms);
                $result = defined($error) ? {error => $error} : {status => 'cancelling'};
            }
        } elsif ($method eq 'GET' && defined($op) && $op eq 'summary') {
            my ($summary, $readError) = FHEMCMS_SatScanSavedSummary($dir, $widget);
            $result = defined($readError) ? {error => $readError}
                : {status => 'idle', (defined($summary) ? (result => $summary) : ())};
        } elsif ($method eq 'GET' && defined($op) && $op eq 'status') {
            my $job = $FHEMCMS_SAT_SCAN_JOBS{$cms};
            if ($job && $job->{widget} eq $widgetId && $job->{host} eq $widget->{satipHost}
                && defined($FW_webArgs{job}) && !ref($FW_webArgs{job}) && $FW_webArgs{job} eq $job->{token}) {
                my $scan = $job->{scan};
                my @channels = values %{$scan->{channels}};
                $result = {status => $job->{status}, completed => $scan->{completed},
                    total => scalar(keys %{$scan->{known}}),
                    failedCount => $scan->{failed},
                    warningCount => scalar(@{$scan->{warnings}}),
                    (defined($scan->{active}) ? (active => {%{$scan->{active}}}) : ()),
                    tvCount => scalar(grep { $_->{kind} eq 'tv' } @channels),
                    radioCount => scalar(grep { $_->{kind} eq 'radio' } @channels),
                    warnings => [map { $_->{error} } @{$scan->{warnings}}[
                        (@{$scan->{warnings}} > 5 ? @{$scan->{warnings}} - 5 : 0) .. $#{$scan->{warnings}}]],
                    (defined($job->{error}) ? (error => $job->{error}) : ()),
                    (defined($job->{result}) ? (result => $job->{result}) : ())};
            } else {
                $result = {error => 'Kein passender SAT>IP-Suchlauf aktiv'};
            }
        } else {
            $result = {error => 'Ungueltige SAT>IP-Suchlaufaktion'};
        }
    }
    return ('application/json; charset=utf-8', JSON::PP->new->utf8->canonical->encode($result));
}

sub FHEMCMS_SatScanNext {
    my ($job) = @_;
    return if (!$job || ($job->{status} // '') ne 'running');
    if ($job->{persist}) {
        my ($widget, undef, $error) = FHEMCMS_SatScanWidget($job->{cms}, $job->{widget});
        if (defined($error) || $widget->{satipHost} ne $job->{host}) {
            $job->{status} = 'error';
            $job->{error} = 'Receiver wurde waehrend des Suchlaufs geaendert';
            FHEMCMS_SatScanCleanup($job);
            return;
        }
    }
    my ($transponder, $error) = FHEMCMS::SatScan::next_transponder($job->{scan});
    if (defined($error)) {
        $job->{status} = 'error';
        $job->{error} = $error;
        FHEMCMS_SatScanCleanup($job);
        return;
    }
    if (!defined($transponder)) {
        if ($job->{scan}{successful}) {
            my $saveError = $job->{persist} ? FHEMCMS_SatScanSave($job) : undef;
            $job->{status} = defined($saveError) ? 'error' : 'done';
            $job->{error} = $saveError if (defined($saveError));
        } else {
            $job->{status} = 'error';
            my $last = $job->{scan}{warnings}[-1]{error};
            $job->{error} = 'Kein Transponder konnte erfolgreich durchsucht werden'
                . (defined($last) ? ": $last" : '');
        }
        FHEMCMS_SatScanCleanup($job);
        return;
    }
    my $request = {cms => $job->{cms}, token => $job->{token}, host => $job->{host},
        transponder => $transponder, cancelPath => $job->{cancelPath}, includeData => $job->{includeData}};
    my ($http, $httpError) = FHEMCMS_SatHttpStart($job->{host}, $transponder,
        sub {
            my ($channels, $error, $transponders, $inherited) = @_;
            my $current = $FHEMCMS_SAT_SCAN_JOBS{$request->{cms}};
            return if (!$current || $current != $job || ($current->{token} // '') ne $request->{token});
            my $http = delete($job->{http});
            if (defined($error) && ($job->{status} // '') eq 'running') {
                my $t = $request->{transponder};
                my $context = "src=$t->{src} freq=$t->{freq} pol=$t->{pol}"
                    . " msys=$t->{msys} mtype=$t->{mtype} sr=$t->{sr} fec=$t->{fec}";
                my $nit = $http ? $http->{nitDiagnostic} : undef;
                my $detail = $nit ? "; NIT=$nit->{received}/$nit->{expected}"
                    . " Wechsel=$nit->{changes} Ende=$nit->{reason}" : '';
                if ($error eq 'Keine gueltigen PAT-/SDT-Daten innerhalb von 5 Sekunden') {
                    Log3($job->{cms}, 3, "FHEMCMS: SAT>IP-Probe: $error; $context; Anschlussstatus unbekannt");
                    FHEMCMS_SatScanDone(encode_base64(JSON::PP->new->utf8->encode({
                        cms => $request->{cms}, token => $request->{token}, error => $error}), ''));
                    return;
                }
                Log3($job->{cms}, 3, "FHEMCMS: SAT>IP-HTTP-Suchlauf fehlgeschlagen ($error; $context$detail), versuche RTSP");
                $job->{fallback} = $request;
                InternalTimer(Time::HiRes::time() + 0.4, 'FHEMCMS_SatScanFallback', $job, 0);
                return;
            }
            FHEMCMS_SatScanDone(encode_base64(JSON::PP->new->utf8->canonical->encode({
                cms => $request->{cms}, token => $request->{token},
                channels => $channels, transponders => $transponders, error => $error,
                inherited => $inherited ? JSON::PP::true : JSON::PP::false}), ''));
        }, $job->{includeData});
    if ($http) {
        $job->{http} = $http;
        return;
    }
    Log3($job->{cms}, 3, "FHEMCMS: SAT>IP-HTTP-Suchlauf nicht verfuegbar ($httpError), versuche RTSP");
    FHEMCMS_SatScanStartWorker($job, $request);
    return;
}

sub FHEMCMS_SatScanFallback {
    my ($job) = @_;
    my $request = delete($job->{fallback});
    return if (!$request || ($job->{status} // '') ne 'running'
        || ($FHEMCMS_SAT_SCAN_JOBS{$request->{cms}} // '') ne $job
        || ($job->{token} // '') ne $request->{token});
    FHEMCMS_SatScanStartWorker($job, $request);
    return;
}

sub FHEMCMS_SatScanStartWorker {
    my ($job, $request) = @_;
    my $argument = encode_base64(JSON::PP->new->utf8->canonical->encode($request), '');
    my $worker = eval {
        BlockingCall('FHEMCMS_SatScanWorker', $argument, 'FHEMCMS_SatScanDone',
            35, 'FHEMCMS_SatScanAbort', $argument);
    };
    if ($@ || ref($worker) ne 'HASH' || !defined($worker->{pid})
        || $worker->{pid} !~ /\A(?:WAITING:|-?[1-9][0-9]*)\z/) {
        $job->{status} = 'error';
        $job->{error} = 'SAT>IP-Transpondersuchlauf konnte nicht gestartet werden';
        FHEMCMS_SatScanCleanup($job);
        return;
    }
    $job->{worker} = $worker if (($job->{status} // '') eq 'running');
    return;
}

sub FHEMCMS_SatScanWorker {
    my ($argument) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($argument // '')) };
    return '' if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{cms})
        || !defined($request->{token}) || ref($request->{token})
        || $request->{token} !~ /\A[0-9a-f]{64}\z/
        || !defined($request->{cancelPath}) || ref($request->{cancelPath}));
    my $cancelError;
    my $cancelled = sub {
        my $file = $request->{cancelPath};
        if (-l $file || !open(my $input, '<:raw', $file)) {
            $cancelError = 'SAT>IP-Abbruchstatus konnte nicht gelesen werden';
            return 1;
        } else {
            my $count = read($input, my $flag, 1);
            my $closed = close($input);
            if (!defined($count) || !$closed) {
                $cancelError = 'SAT>IP-Abbruchstatus konnte nicht gelesen werden';
                return 1;
            }
            return $count ? 1 : 0;
        }
    };
    my ($channels, $error, $transponders, $inherited);
    my $ok = eval {
        ($channels, $error, $transponders, $inherited) = FHEMCMS::SatRtsp::scan_transponder(
            $request->{host}, $request->{transponder}, 8, $cancelled, $request->{includeData});
        1;
    };
    if (!$ok) {
        Log3($request->{cms}, 2, 'FHEMCMS: SAT>IP-Transpondersuchlauf unerwartet fehlgeschlagen');
        $error = 'SAT>IP-Transpondersuchlauf unerwartet fehlgeschlagen';
    }
    $error = $cancelError if (defined($cancelError));
    return encode_base64(JSON::PP->new->utf8->canonical->encode({
        cms => $request->{cms}, token => $request->{token},
        channels => $channels, transponders => $transponders, error => $error,
        inherited => $inherited ? JSON::PP::true : JSON::PP::false}), '');
}

sub FHEMCMS_SatScanDone {
    my ($encoded) = @_;
    my $result = eval { JSON::PP->new->utf8->decode(decode_base64($encoded // '')) };
    return if ($@ || ref($result) ne 'HASH' || !FHEMCMS_ValidName($result->{cms})
        || !defined($result->{token}) || ref($result->{token})
        || $result->{token} !~ /\A[0-9a-f]{64}\z/);
    my $job = $FHEMCMS_SAT_SCAN_JOBS{$result->{cms}};
    return if (!$job || ($job->{token} // '') ne $result->{token});
    delete($job->{worker});
    if (($job->{status} // '') eq 'cancelling') {
        if (defined($result->{error}) && !ref($result->{error})
            && $result->{error} eq 'SAT>IP-Suchlauf abgebrochen') {
            $job->{status} = 'cancelled';
        } else {
            $job->{status} = 'error';
            $job->{error} = 'SAT>IP-Suchlauf konnte nicht sicher abgebrochen werden';
        }
        FHEMCMS_SatScanCleanup($job);
        return;
    }
    return if (($job->{status} // '') ne 'running');
    my $active = $job->{scan}{active};
    my $error = FHEMCMS::SatScan::record($job->{scan}, $result->{channels},
        $result->{transponders}, $result->{error});
    if (defined($error)) {
        $job->{status} = 'error';
        $job->{error} = $error;
        FHEMCMS_SatScanCleanup($job);
        return;
    }
    if ($result->{inherited}) {
        my $message = 'Aktuelle NIT unvollstaendig; Position anhand bestaetigter Transponderkennung zugeordnet';
        push(@{$job->{scan}{warnings}}, {transponder => $active, error => $message});
        Log3($job->{cms}, 3, "FHEMCMS: SAT>IP-Suchlauf: $message; src=$active->{src} freq=$active->{freq} pol=$active->{pol}");
    }
    FHEMCMS_SatScanNext($job);
    return;
}

sub FHEMCMS_SatScanAbort {
    my ($argument, $reason) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($argument // '')) };
    return if ($@ || ref($request) ne 'HASH' || !FHEMCMS_ValidName($request->{cms})
        || !defined($request->{token}) || ref($request->{token})
        || $request->{token} !~ /\A[0-9a-f]{64}\z/);
    my $job = $FHEMCMS_SAT_SCAN_JOBS{$request->{cms}};
    return if (!$job || ($job->{token} // '') ne $request->{token});
    delete($job->{worker});
    $job->{status} = 'error';
    $job->{error} = defined($reason) && $reason eq 'Process died prematurely'
        ? 'SAT>IP-Transpondersuchlauf wurde unerwartet beendet'
        : 'SAT>IP-Transpondersuchlauf hat das Zeitlimit ueberschritten';
    FHEMCMS_SatScanCleanup($job);
    return;
}

sub FHEMCMS_SatScanCancel {
    my ($cms) = @_;
    my $job = $FHEMCMS_SAT_SCAN_JOBS{$cms};
    return 'Kein SAT>IP-Suchlauf aktiv' if (!$job || ($job->{status} // '') ne 'running');
    if ($job->{http}) {
        $job->{status} = 'cancelling';
        FHEMCMS_SatHttpFinish($job->{http}, 'SAT>IP-Suchlauf abgebrochen');
        return undef;
    }
    if ($job->{fallback}) {
        RemoveInternalTimer($job, 'FHEMCMS_SatScanFallback');
        delete($job->{fallback});
        $job->{status} = 'cancelled';
        FHEMCMS_SatScanCleanup($job);
        return undef;
    }
    my $handle = $job->{cancelHandle};
    return 'SAT>IP-Suchlauf kann nicht abgebrochen werden' if (!$handle);
    my $written = syswrite($handle, '1');
    if (!defined($written) || $written != 1) {
        return 'SAT>IP-Suchlauf konnte nicht abgebrochen werden';
    }
    $job->{status} = 'cancelling';
    return undef;
}

sub FHEMCMS_SatScanCleanup {
    my ($job) = @_;
    my $handle = delete($job->{cancelHandle});
    my $path = delete($job->{cancelPath});
    my $ok = 1;
    $ok = 0 if ($handle && !close($handle));
    $ok = 0 if (defined($path) && !unlink($path) && -e $path);
    if (!$ok) {
        $job->{status} = 'error';
        $job->{error} = 'SAT>IP-Abbruchdatei konnte nicht entfernt werden';
        Log3($job->{cms}, 2, "FHEMCMS: $job->{error}");
    }
    return;
}

1;
