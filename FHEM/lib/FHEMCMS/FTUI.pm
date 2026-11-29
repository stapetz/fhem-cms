package main;

use strict;
use warnings;
use Cwd qw(abs_path);
use File::Spec;
use JSON::PP ();

sub FHEMCMS_FtuiSources {
    my ($custom) = @_;
    my $modpath = $main::attr{global}{modpath};
    return 'FHEM-Verzeichnis ist nicht verfuegbar' if (!defined($modpath) || $modpath eq '');
    my $www = abs_path(File::Spec->catdir($modpath, 'www'));
    return 'FHEM-www-Verzeichnis ist nicht verfuegbar' if (!defined($www) || !-d $www);
    my @roots = defined($custom) ? ($custom) : ('tablet', 'ftui');
    for my $root (@roots) {
        return 'Ungueltiges FTUI-Verzeichnis'
            if ($root !~ /\A[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}\z/
                || lc($root) eq 'fhem-cms' || lc($root) eq 'fhem-cms-data');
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
                    if (@pages > 500) {
                        closedir($dh);
                        return 'FTUI-Suche abgebrochen: mehr als 500 HTML-Seiten';
                    }
                }
            }
            closedir($dh) or return 'FTUI-Verzeichnis konnte nicht geschlossen werden';
        }
        push @installations, { root => $root, pages => [sort @pages] };
    }
    return JSON::PP->new->utf8->canonical->encode({ installations => \@installations });
}

1;
