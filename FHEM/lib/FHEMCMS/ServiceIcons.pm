package main;

use strict;
use warnings;
use JSON::PP ();

our (%attr, %defs, %FHEMCMS_SERVICE_ICON_STATE);
our $FHEMCMS_SERVICE_ICON_CATALOG;
our $FHEMCMS_SERVICE_ICON_BASE = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons';
# Logos liegen als normale Bild-Assets im Assetmanager; der Dateiname <app-typ>.<endung> ordnet sie zu.
our $FHEMCMS_SERVICE_ICON_FOLDER = 'device-icons';
our $FHEMCMS_SERVICE_ICON_MAX_FILES = 200;
our $FHEMCMS_SERVICE_ICON_MAX_PENDING = 8;
our $FHEMCMS_SERVICE_ICON_MAX_SVG = 262144;
our $FHEMCMS_SERVICE_ICON_MAX_PNG = 524288;

my $FHEMCMS_SERVICE_ICON_SLUG = qr/[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?/;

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

# Liest die Logos aus dem Ordner device-icons des Assetkatalogs: App-Typ => Bildreferenz (media/...).
sub FHEMCMS_ServiceIconAssets {
    my ($name) = @_;
    my %icons;
    my $loaded = eval {
        my ($catalog) = FHEMCMS_AssetLoad($name);
        my ($folder) = grep { $_->{parent} eq 'root' && lc($_->{name}) eq lc($FHEMCMS_SERVICE_ICON_FOLDER) }
            @{$catalog->{folders}};
        my %rank = (svg => 0, png => 1, webp => 2, jpg => 3, jpeg => 3, gif => 4);
        my %best;
        for my $asset ($folder ? @{$catalog->{assets}} : ()) {
            next if (!$asset->{image} || $asset->{folder} ne $folder->{id} || exists($asset->{variantOf})
                || lc($asset->{name}) !~ /\A($FHEMCMS_SERVICE_ICON_SLUG)\.(svg|png|webp|jpe?g|gif)\z/);
            my ($slug, $extension) = ($1, $2);
            next if (defined($best{$slug}) && $best{$slug} <= $rank{$extension});
            $best{$slug} = $rank{$extension};
            $icons{$slug} = "media/$asset->{file}";
        }
        1;
    };
    return $loaded ? (\%icons, undef) : (undef, 'Assetkatalog ist nicht lesbar');
}

sub FHEMCMS_ServiceIconsGet {
    my ($name) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
    my ($icons, $error) = FHEMCMS_ServiceIconAssets($name);
    return $error if (defined($error));
    my $state = $FHEMCMS_SERVICE_ICON_STATE{$name} // {};
    return JSON::PP->new->utf8->canonical->encode({
        external => ($attr{$name}{allowExternalLookups} // '0') eq '1' ? JSON::PP::true : JSON::PP::false,
        folder => $FHEMCMS_SERVICE_ICON_FOLDER,
        icons => $icons,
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
    my ($cached, $error) = FHEMCMS_ServiceIconAssets($name);
    return $error if (defined($error));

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
    my $max = $format eq 'svg' ? $FHEMCMS_SERVICE_ICON_MAX_SVG : $FHEMCMS_SERVICE_ICON_MAX_PNG;
    my $error = (($param->{code} // '') =~ /\A200\z/ && defined($data) && !ref($data) && length($data) <= $max)
        ? FHEMCMS_AssetImport($name, $FHEMCMS_SERVICE_ICON_FOLDER, "$slug.$format", $format, $data)
        : 'Icon nicht verfuegbar';
    if (!defined($error)) {
        delete($state->{$slug});
        Log3($name, 4, "FHEMCMS ($name): Dienst-Icon $slug.$format im Assetmanager abgelegt");
        return;
    }
    if ($error =~ /\AUpload laeuft/) {
        delete($state->{$slug});
        return;
    }
    # Ungeeignetes, gesperrtes oder fehlendes SVG: das PNG derselben App versuchen.
    return FHEMCMS_ServiceIconRequest($name, $slug, $icon, 'png') if ($format eq 'svg');
    $state->{$slug} = 'missing';
    Log3($name, 4, "FHEMCMS ($name): Dienst-Icon $slug nicht uebernommen: $error");
    return;
}

sub FHEMCMS_ServiceIconCancel {
    my ($hash) = @_;
    delete($FHEMCMS_SERVICE_ICON_STATE{$hash->{NAME} // ''}) if (ref($hash) eq 'HASH');
    return;
}

1;
