package main;

use strict;
use warnings;
use Encode ();
use File::Path qw(make_path);
use File::Spec;
use JSON::PP ();

our (%attr, %defs, %FHEMCMS_SERVICE_ICON_STATE, $FW_chash, $FW_httpRetCode);
our $FHEMCMS_SERVICE_ICON_CATALOG;
our $FHEMCMS_SERVICE_ICON_BASE = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons';
our $FHEMCMS_SERVICE_ICON_MAX_FILES = 200;
our $FHEMCMS_SERVICE_ICON_MAX_PENDING = 8;
our $FHEMCMS_SERVICE_ICON_MAX_SVG = 262144;
our $FHEMCMS_SERVICE_ICON_MAX_PNG = 524288;

my $FHEMCMS_SERVICE_ICON_SLUG = qr/[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?/;
my $FHEMCMS_SERVICE_ICON_SVG_ELEMENTS = qr/\A(?:svg|g|path|circle|ellipse|rect|line|polyline|polygon|defs
    |linearGradient|radialGradient|stop|clipPath|mask|title|desc|use|symbol|style|pattern|filter|fe[A-Za-z]+)\z/x;

# App-Katalog aus service_signatures.json; "icon" nennt einen abweichenden Dashboard-Icons-Namen.
sub FHEMCMS_ServiceIconCatalog {
    return $FHEMCMS_SERVICE_ICON_CATALOG if (ref($FHEMCMS_SERVICE_ICON_CATALOG) eq 'ARRAY');
    my (@catalog, %seen);
    my $signatures = eval { FHEMCMS::NetworkHttpProbe::_load_signatures() };
    for my $entry (ref($signatures) eq 'ARRAY' ? @{$signatures} : ()) {
        next if (ref($entry) ne 'HASH' || @catalog >= 500);
        my ($appType, $icon) = @{$entry}{qw(appType icon)};
        next if (!defined($appType) || ref($appType) || $appType !~ /\A[a-z0-9_-]{1,32}\z/ || $seen{$appType}++);
        my $name = FHEMCMS_NetworkProbeText($entry->{name}, 64);
        push(@catalog, {appType => $appType, name => $name ne '' ? $name : $appType,
            (defined($icon) && !ref($icon) && $icon =~ /\A[a-z0-9-]{1,48}\z/ ? (icon => $icon) : ())});
    }
    $FHEMCMS_SERVICE_ICON_CATALOG = \@catalog;
    return $FHEMCMS_SERVICE_ICON_CATALOG;
}

sub FHEMCMS_ServiceIconDir {
    my ($name, $create) = @_;
    return ('Ungueltiges Device') if (!FHEMCMS_ValidName($name));
    my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
    return ($error) if (defined($error));
    my $dir = File::Spec->catdir($dataDir, 'service-icons');
    return ('Symlink fuer das Icon-Verzeichnis ist nicht erlaubt') if (-l $dir);
    if ($create && !-d $dir) {
        my $errors;
        make_path($dir, {mode => 0750, error => \$errors});
        return ('Icon-Verzeichnis konnte nicht angelegt werden') if (ref($errors) eq 'ARRAY' && @{$errors});
    }
    return (undef, $dir);
}

sub FHEMCMS_ServiceIconList {
    my ($dir) = @_;
    my %icons;
    return \%icons if (!defined($dir) || !opendir(my $dh, $dir));
    for my $file (sort readdir($dh)) {
        next if ($file !~ /\A($FHEMCMS_SERVICE_ICON_SLUG)\.(svg|png)\z/);
        my ($slug, $extension) = ($1, $2);
        my $path = File::Spec->catfile($dir, $file);
        $icons{$slug} //= $extension if (!-l $path && -f $path);
    }
    closedir($dh);
    return \%icons;
}

sub FHEMCMS_ServiceIconsGet {
    my ($name) = @_;
    my ($error, $dir) = FHEMCMS_ServiceIconDir($name);
    return $error if (defined($error));
    my $state = $FHEMCMS_SERVICE_ICON_STATE{$name} // {};
    return JSON::PP->new->utf8->canonical->encode({
        external => ($attr{$name}{allowExternalLookups} // '0') eq '1' ? JSON::PP::true : JSON::PP::false,
        icons => [sort keys %{FHEMCMS_ServiceIconList($dir)}],
        pending => [sort grep { $state->{$_} eq 'pending' } keys %{$state}],
        missing => [sort grep { $state->{$_} eq 'missing' } keys %{$state}],
        catalog => FHEMCMS_ServiceIconCatalog(),
    });
}

sub FHEMCMS_ServiceIconRequest {
    my ($name, $slug, $icon, $format) = @_;
    HttpUtils_NonblockingGet({
        url => "$FHEMCMS_SERVICE_ICON_BASE/$format/$icon.$format",
        timeout => 10,
        sslargs => {SSL_verify_mode => 1, SSL_verifycn_scheme => 'http'},
        cmsName => $name, cmsSlug => $slug, cmsIcon => $icon, cmsFormat => $format,
        callback => \&FHEMCMS_ServiceIconDone,
    });
    return;
}

sub FHEMCMS_ServiceIconsFetch {
    my ($name, $list) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
    return 'Externe Abrufe sind nicht freigegeben (attr ' . $name . ' allowExternalLookups 1)'
        if (($attr{$name}{allowExternalLookups} // '0') ne '1');
    return 'Nicht-blockierende HTTP-Abrufe sind nicht verfuegbar' if (!defined(&HttpUtils_NonblockingGet));
    my @slugs = (defined($list) && !ref($list)) ? split(/,/, $list, -1) : ();
    return "Es werden 1 bis $FHEMCMS_SERVICE_ICON_MAX_PENDING gueltige Icon-Kennungen erwartet"
        if (!@slugs || @slugs > $FHEMCMS_SERVICE_ICON_MAX_PENDING
            || grep { $_ !~ /\A$FHEMCMS_SERVICE_ICON_SLUG\z/ } @slugs);
    my ($error, $dir) = FHEMCMS_ServiceIconDir($name, 1);
    return $error if (defined($error));

    my $cached = FHEMCMS_ServiceIconList($dir);
    my $state = ($FHEMCMS_SERVICE_ICON_STATE{$name} //= {});
    my %alias = map { $_->{appType} => $_->{icon} } grep { defined($_->{icon}) } @{FHEMCMS_ServiceIconCatalog()};
    for my $slug (@slugs) {
        next if ($cached->{$slug} || $state->{$slug});
        my $pending = scalar grep { $_ eq 'pending' } values %{$state};
        last if ($pending >= $FHEMCMS_SERVICE_ICON_MAX_PENDING
            || keys(%{$cached}) + $pending >= $FHEMCMS_SERVICE_ICON_MAX_FILES);
        $state->{$slug} = 'pending';
        FHEMCMS_ServiceIconRequest($name, $slug, $alias{$slug} // $slug, 'svg');
    }
    return undef;
}

# Fremde SVG-Dateien nur mit bekannten Elementen, ohne Skripte, Ereignisattribute und externe Verweise annehmen.
sub FHEMCMS_ServiceIconSvgSafe {
    my ($data) = @_;
    return 0 if (!defined($data) || ref($data) || length($data) < 20
        || length($data) > $FHEMCMS_SERVICE_ICON_MAX_SVG || $data =~ /\x00/);
    my $text = eval { Encode::decode('UTF-8', $data, Encode::FB_CROAK | Encode::LEAVE_SRC) };
    return 0 if (!defined($text));
    $text =~ s/\A\x{FEFF}?\s*(?:<\?xml\s[^<>]*\?>\s*)?//;
    $text =~ s/<!--.*?-->//gs;
    return 0 if ($text !~ /\A\s*<svg[\s>]/ || $text =~ /<[!?]/);
    while ($text =~ /<\/?([^\s\/>]*)/g) {
        return 0 if ($1 !~ $FHEMCMS_SERVICE_ICON_SVG_ELEMENTS);
    }
    return 0 if ($text =~ /[\s"'\/]on[A-Za-z]+\s*=/
        || $text =~ /href\s*=\s*(?!["']#[A-Za-z0-9_.:-]*["'])/i
        || $text =~ /url\s*\(\s*["']?\s*(?!#)/i
        || $text =~ /\@import|javascript:|expression\s*\(/i);
    return 1;
}

sub FHEMCMS_ServiceIconPngValid {
    my ($data) = @_;
    return (defined($data) && !ref($data) && length($data) >= 67 && length($data) <= $FHEMCMS_SERVICE_ICON_MAX_PNG
        && substr($data, 0, 8) eq "\x89PNG\r\n\x1a\n" && substr($data, 12, 4) eq 'IHDR') ? 1 : 0;
}

sub FHEMCMS_ServiceIconDone {
    my ($param, $err, $data) = @_;
    return if (ref($param) ne 'HASH');
    my ($name, $slug, $icon, $format) = @{$param}{qw(cmsName cmsSlug cmsIcon cmsFormat)};
    return if (!FHEMCMS_ValidName($name) || !defined($slug) || $slug !~ /\A$FHEMCMS_SERVICE_ICON_SLUG\z/
        || !defined($icon) || $icon !~ /\A[a-z0-9-]{1,48}\z/ || !defined($format) || $format !~ /\A(?:svg|png)\z/);
    my $state = $FHEMCMS_SERVICE_ICON_STATE{$name};
    return if (ref($state) ne 'HASH' || ($state->{$slug} // '') ne 'pending');
    # Netzfehler sind kein Beleg fuer ein fehlendes Icon und duerfen spaeter erneut versucht werden.
    if ((defined($err) && $err ne '') || ($attr{$name}{allowExternalLookups} // '0') ne '1'
        || ref($defs{$name}) ne 'HASH') {
        delete($state->{$slug});
        return;
    }
    my $valid = ($param->{code} // '') =~ /\A200\z/
        && ($format eq 'svg' ? FHEMCMS_ServiceIconSvgSafe($data) : FHEMCMS_ServiceIconPngValid($data));
    if (!$valid) {
        return FHEMCMS_ServiceIconRequest($name, $slug, $icon, 'png') if ($format eq 'svg');
        $state->{$slug} = 'missing';
        return;
    }
    my ($error, $dir) = FHEMCMS_ServiceIconDir($name, 1);
    $error //= FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dir, "$slug.$format"), $data);
    if (defined($error)) {
        $state->{$slug} = 'missing';
        Log3($name, 2, "FHEMCMS ($name): Dienst-Icon $slug konnte nicht gespeichert werden");
        return;
    }
    delete($state->{$slug});
    Log3($name, 4, "FHEMCMS ($name): Dienst-Icon $slug.$format gespeichert");
    return;
}

sub FHEMCMS_ServiceIconImage {
    my ($arg) = @_;
    my ($path, $type);
    my $ok = eval {
        die "Ungueltige Icon-Anfrage\n" if (!defined($arg) || ref($arg)
            || $arg !~ m{\A/fhemcms-icons/([A-Za-z0-9_.-]{1,128})/($FHEMCMS_SERVICE_ICON_SLUG)\z});
        my ($name, $slug) = ($1, $2);
        die "Zugriff verweigert\n" if (!Authorized($FW_chash, 'cmd', 'get') || !Authorized($FW_chash, 'devicename', $name));
        die "CMS-Device nicht gefunden\n" if (!$defs{$name} || ($defs{$name}{TYPE} // '') ne 'FHEMCMS');
        my ($error, $dir) = FHEMCMS_ServiceIconDir($name);
        die "Icon-Verzeichnis nicht verfuegbar\n" if (defined($error));
        my $extension = FHEMCMS_ServiceIconList($dir)->{$slug};
        die "Icon nicht gefunden\n" if (!defined($extension));
        $type = $extension eq 'svg' ? 'image/svg+xml' : 'image/png';
        $path = File::Spec->catfile($dir, "$slug.$extension");
        1;
    };
    if (!$ok) {
        $FW_httpRetCode = '404 Not Found';
        return ('text/plain; charset=utf-8', 'Icon nicht verfuegbar');
    }
    return FHEMCMS_AssetStream($path, $type, 'inline', 'Icon konnte nicht gelesen werden');
}

sub FHEMCMS_ServiceIconCancel {
    my ($hash) = @_;
    delete($FHEMCMS_SERVICE_ICON_STATE{$hash->{NAME} // ''}) if (ref($hash) eq 'HASH');
    return;
}

1;
