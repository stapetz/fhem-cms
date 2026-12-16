package main;

use strict;
use warnings;
use Cwd qw(abs_path);
use File::Spec;
use JSON::PP ();

sub FHEMCMS_FtuiRootValid {
    my ($root) = @_;
    return defined($root) && !ref($root) && length($root) <= 256
        && $root =~ m{\A[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}(?:/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}){0,3}\z}
        && $root !~ m{\A(?:fhem-cms|fhem-cms-data)(?:/|\z)}i;
}

sub FHEMCMS_FtuiDevice {
    my ($name, $www) = @_;
    my $hash = $main::defs{$name};
    my $type = $hash->{TYPE};
    return { name => $name, type => $type, status => 'available', format => 'FUIP' }
        if ($type eq 'FUIP');
    my $result = { name => $name, type => $type, status => 'unsupported', reason => 'UNSAFE_DEVICE_SOURCE' };
    my $settings = $hash->{fhem};
    return $result if (ref($settings) ne 'HASH');
    my ($directory, $route) = @{$settings}{qw(directory infix)};
    return $result if (!defined($directory) || ref($directory) || length($directory) > 1024
        || $directory =~ /[\x00-\x1f\x7f]/ || !defined($route) || ref($route));
    $route =~ s{\A/}{};
    $route =~ s{/\z}{};
    return $result if (!FHEMCMS_FtuiRootValid($route) || $route =~ m{/});
    my $extension = $main::data{FWEXT}{"/$route"};
    return $result if (ref($extension) ne 'HASH' || ($extension->{deviceName} // '') ne $name);
    my $real = abs_path($directory);
    return $result if (!defined($real) || !-d $real || !FHEMCMS_IsChildPath($real, $www));
    my $root = File::Spec->abs2rel($real, $www);
    return $result if (!FHEMCMS_FtuiRootValid($root));
    # Reject aliases through symlinks as well as symlinked children of www.
    my $lexicalWww = File::Spec->rel2abs(File::Spec->catdir($main::attr{global}{modpath}, 'www'));
    my $absolute = File::Spec->rel2abs($directory);
    my $lexical = File::Spec->abs2rel($absolute, $lexicalWww);
    if (grep { $_ eq '..' } File::Spec->splitdir($lexical)) {
        $lexicalWww = $www;
        $lexical = File::Spec->abs2rel($absolute, $lexicalWww);
    }
    my @parts = File::Spec->splitdir($lexical);
    return $result if (grep { $_ eq '..' } @parts);
    my $path = $lexicalWww;
    for my $part (@parts) {
        $path = File::Spec->catdir($path, $part);
        return $result if (-l $path);
    }
    return { name => $name, type => $type, status => 'available', root => $root, route => $route };
}

sub FHEMCMS_FtuiDevices {
    return 'Device-Berechtigungen konnten nicht geprueft werden'
        if (defined($main::FW_chash) && !defined(&Authorized));
    my $modpath = $main::attr{global}{modpath};
    return 'FHEM-Verzeichnis ist nicht verfuegbar' if (!defined($modpath) || $modpath eq '');
    my $www = abs_path(File::Spec->catdir($modpath, 'www'));
    return 'FHEM-www-Verzeichnis ist nicht verfuegbar' if (!defined($www) || !-d $www);
    my @devices;
    for my $name (sort keys %main::defs) {
        next if (!FHEMCMS_ValidName($name) || ref($main::defs{$name}) ne 'HASH'
            || ($main::defs{$name}{TYPE} // '') !~ /\A(?:HTTPSRV|FUIP)\z/);
        next if (defined($main::FW_chash) && !Authorized($main::FW_chash, 'devicename', $name));
        my $device = FHEMCMS_FtuiDevice($name, $www);
        my $attributes = $main::attr{$name};
        my $alias = ref($attributes) eq 'HASH' ? $attributes->{alias} : undef;
        $device->{alias} = $alias if (defined($alias) && !ref($alias) && length($alias) <= 128
            && $alias !~ /[\x00-\x1f\x7f]/);
        push @devices, $device;
        return 'Zu viele FTUI-Einstiege' if (@devices > 100);
    }
    return JSON::PP->new->utf8->canonical->encode({ devices => \@devices });
}

sub FHEMCMS_FtuiSources {
    my ($custom, $deviceName) = @_;
    my $modpath = $main::attr{global}{modpath};
    return 'FHEM-Verzeichnis ist nicht verfuegbar' if (!defined($modpath) || $modpath eq '');
    my $www = abs_path(File::Spec->catdir($modpath, 'www'));
    return 'FHEM-www-Verzeichnis ist nicht verfuegbar' if (!defined($www) || !-d $www);
    my $device;
    if (defined($deviceName)) {
        return 'Ungueltiges FTUI-Device' if ($custom ne 'device' || !FHEMCMS_ValidName($deviceName));
        return 'Device-Berechtigungen konnten nicht geprueft werden'
            if (defined($main::FW_chash) && !defined(&Authorized));
        return 'Zugriff auf FTUI-Device verweigert'
            if (defined($main::FW_chash) && !Authorized($main::FW_chash, 'devicename', $deviceName));
        my $hash = $main::defs{$deviceName};
        return 'Kein unterstuetzter FTUI-Einstieg' if (ref($hash) ne 'HASH'
            || ($hash->{TYPE} // '') !~ /\A(?:HTTPSRV|FUIP)\z/);
        $device = FHEMCMS_FtuiDevice($deviceName, $www);
        return 'FUIP verwendet fuipmigration statt HTML-Verzeichnisimport' if ($device->{type} eq 'FUIP');
        return 'FTUI-Device hat kein sicheres Verzeichnis unter www'
            if ($device->{status} ne 'available');
        $custom = $device->{root};
    }
    my @roots = defined($custom) ? ($custom) : ('tablet', 'ftui');
    for my $root (@roots) {
        return 'Ungueltiges FTUI-Verzeichnis'
            if (!FHEMCMS_FtuiRootValid($root)
                || (!defined($deviceName) && $root =~ m{/}));
    }

    my @installations;
    my $visited = 0;
    for my $root (@roots) {
        my $base = File::Spec->catdir($www, $root);
        if (!-e $base && !-l $base) {
            return 'FTUI-Verzeichnis nicht gefunden' if (defined($custom));
            next;
        }
        my $realBase = abs_path($base);
        return 'FTUI-Verzeichnis ist nicht lesbar oder ein symbolischer Link'
            if (-l $base || !-d $base || !defined($realBase) || !FHEMCMS_IsChildPath($realBase, $www));
        my @pending = (['', 0]);
        my @pages;
        my %details;
        while (@pending) {
            my ($relative, $depth) = @{shift @pending};
            my $directory = $relative eq '' ? $base : File::Spec->catdir($base, split('/', $relative));
            my $realDirectory = abs_path($directory);
            return 'FTUI-Unterverzeichnis ist nicht lesbar oder ein symbolischer Link'
                if (-l $directory || !-d $directory || !defined($realDirectory)
                    || ($relative ne '' && !FHEMCMS_IsChildPath($realDirectory, $realBase)));
            opendir(my $dh, $directory) or return 'FTUI-Verzeichnis konnte nicht gelesen werden';
            while (defined(my $entry = readdir($dh))) {
                next if ($entry eq '.' || $entry eq '..');
                if (++$visited > 3000) {
                    closedir($dh);
                    return 'FTUI-Suche abgebrochen: mehr als 3000 Verzeichniseintraege';
                }
                next if ($entry !~ /\A[A-Za-z0-9_][A-Za-z0-9_. -]{0,127}\z/);
                my $path = $relative eq '' ? $entry : "$relative/$entry";
                next if (length($path) > 256);
                my $full = File::Spec->catfile($directory, $entry);
                next if (-l $full);
                if (-d $full) {
                    next if ($depth >= 3 || $entry =~ /\A(?:components|css|fonts|icons|images|js|lib|modules|node_modules|vendor)\z/i);
                    push @pending, [$path, $depth + 1];
                } elsif (-f $full && $entry =~ /\.html?\z/i) {
                    push @pages, $path;
                    my @stat = stat($full);
                    if (!@stat) {
                        closedir($dh);
                        return 'FTUI-Dateiinformation konnte nicht gelesen werden';
                    }
                    $details{$path} = { bytes => $stat[7], modified => $stat[9] };
                    if (@pages > 500) {
                        closedir($dh);
                        return 'FTUI-Suche abgebrochen: mehr als 500 HTML-Seiten';
                    }
                }
            }
            closedir($dh) or return 'FTUI-Verzeichnis konnte nicht geschlossen werden';
        }
        push @installations, { root => $root, pages => [sort @pages], details => \%details,
            ($device ? (device => $device->{name}, route => $device->{route}) : ()) };
    }
    return JSON::PP->new->utf8->canonical->encode({ installations => \@installations });
}

1;
