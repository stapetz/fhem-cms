package main;

use strict;
use warnings;
use Scalar::Util qw(reftype blessed);
use JSON::PP ();

sub FHEMCMS_FuipHash {
    return ref($_[0]) && (reftype($_[0]) // '') eq 'HASH';
}

sub FHEMCMS_FuipText {
    my ($value, $limit, $field) = @_;
    return undef if (!defined($value));
    die "Ungueltiger FUIP-Feldwert" . (defined($field) ? " ($field)" : '') . "\n"
        if (ref($value) || length($value) > $limit || $value =~ /[\x00-\x1f\x7f]/);
    return "$value";
}

sub FHEMCMS_FuipFields {
    my ($object) = @_;
    my %fields;
    my @complex;
    for my $key (qw(title label text device reading temperature humidity desiredTemp measuredTemp
        set option desiredSet unit pageid linkType posX posY width height sysid)) {
        next if (!exists($object->{$key}));
        my $value = $object->{$key};
        if (ref($value) && (reftype($value) // '') eq 'ARRAY'
            && $key =~ /\A(?:device|reading|temperature|humidity|desiredTemp|measuredTemp)\z/) {
            die "Zu viele FUIP-Mehrfachbindungen ($key)\n" if (@$value > 200);
            push @complex, $key;
            next;
        }
        if (FHEMCMS_FuipHash($value) && $key =~ /\A(?:reading|temperature|humidity|desiredTemp|measuredTemp)\z/) {
            my %binding;
            for my $part (qw(device reading)) {
                my $text = FHEMCMS_FuipText($value->{$part}, 128, "$key.$part");
                $binding{$part} = $text if (defined($text));
            }
            $fields{$key} = \%binding;
        } else {
            my $text = FHEMCMS_FuipText($value, $key =~ /\A(?:title|label|text)\z/ ? 256 : 128, $key);
            $fields{$key} = $text if (defined($text));
        }
    }
    if (exists($object->{content}) && !ref($object->{content})
        && ($object->{content} // '') =~ /\A(?:value|timestamp|both)\z/) {
        $fields{content} = $object->{content};
    }
    $fields{complexFields} = \@complex if (@complex);
    $fields{hasPopup} = JSON::PP::true if (ref($object->{popup}));
    return \%fields;
}

sub FHEMCMS_FuipMigration {
    my ($name) = @_;
    return 'Ungueltiges FUIP-Device' if (!FHEMCMS_ValidName($name));
    return 'Device-Berechtigungen konnten nicht geprueft werden'
        if (defined($main::FW_chash) && !defined(&Authorized));
    return 'Zugriff auf FUIP-Device verweigert'
        if (defined($main::FW_chash) && !Authorized($main::FW_chash, 'devicename', $name));
    my $hash = $main::defs{$name};
    return 'Kein FUIP-Device' if (ref($hash) ne 'HASH' || ($hash->{TYPE} // '') ne 'FUIP');
    return 'Keine geladene FUIP-Seitenkonfiguration' if (!FHEMCMS_FuipHash($hash->{pages}));
    my $result;
    my $ok = eval {
        my $attributes = $main::attr{$name};
        $attributes = {} if (ref($attributes) ne 'HASH');
        my %systems = map { (substr($_, 8) => $attributes->{$_}) }
            grep { /\Abackend_/ } keys %$attributes;
        %systems = (home => 'local') if (!%systems);
        my $default = $attributes->{defaultBackend};
        $default = (sort keys %systems)[0] if (!defined($default) || ref($default) || !exists($systems{$default}));
        my @pages;
        my $bytes = 0;
        my @ids = sort keys %{$hash->{pages}};
        die "Maximal 50 FUIP-Seiten\n" if (@ids > 50);
        for my $id (@ids) {
            my $page = $hash->{pages}{$id};
            die "Ungueltige FUIP-Seite\n" if (!FHEMCMS_FuipHash($page)
                || !defined(FHEMCMS_FuipText($id, 128)));
            die "Ungueltige FUIP-Kachelliste\n" if (ref($page->{cells}) ne 'ARRAY' || @{$page->{cells}} > 200);
            my @cells;
            my $count = 0;
            for my $cell (@{$page->{cells}}) {
                die "Ungueltige FUIP-Kachel\n" if (!FHEMCMS_FuipHash($cell)
                    || ref($cell->{views}) ne 'ARRAY' || @{$cell->{views}} > 200);
                my @views;
                for my $view (@{$cell->{views}}) {
                    die "Maximal 200 FUIP-Views pro Seite\n" if (++$count > 200);
                    die "Ungueltige FUIP-View\n" if (!FHEMCMS_FuipHash($view));
                    my $class = blessed($view) // $view->{class} // '';
                    die "Ungueltiger FUIP-Viewtyp\n" if (ref($class)
                        || $class !~ /\AFUIP::(?:View::)?[A-Za-z0-9_]{1,64}\z/);
                    my $fields = FHEMCMS_FuipFields($view);
                    my $system = $default;
                    for my $object ($view, $cell, $page) {
                        my $id = FHEMCMS_FuipText($object->{sysid}, 128);
                        if (defined($id) && $id ne '' && $id ne '<inherit>') { $system = $id; last; }
                    }
                    if ($system eq 'local' || (!ref($systems{$system}) && ($systems{$system} // '') eq 'local')) {
                        delete $fields->{sysid};
                    } else {
                        $fields->{sysid} = 'remote';
                    }
                    push @views, { class => $class, fields => $fields };
                }
                my $entry = { fields => FHEMCMS_FuipFields($cell), views => \@views };
                $bytes += length(JSON::PP->new->utf8->encode($entry));
                die "FUIP-Importdaten ueberschreiten 1 MiB\n" if ($bytes > 1048576);
                push @cells, $entry;
            }
            push @pages, { id => $id, title => FHEMCMS_FuipText($page->{title}, 256) // $id,
                cells => \@cells, viewCount => $count };
        }
        my $settings = $hash->{fhem};
        my $route = ref($settings) eq 'HASH' ? $settings->{infix} : undef;
        my %routeInfo;
        if (defined($route) && !ref($route) && $route =~ /\A([A-Za-z0-9_-][A-Za-z0-9_.-]{0,127})\/\z/) {
            my $prefix = $1;
            my $extension = $main::data{FWEXT}{"/$route"};
            $routeInfo{route} = $prefix if (ref($extension) eq 'HASH'
                && ($extension->{deviceName} // '') eq $name);
        }
        $result = JSON::PP->new->utf8->canonical->encode({
            format => 'FUIP', version => 1, device => $name, source => 'loaded', pages => \@pages,
            %routeInfo,
        });
        die "FUIP-Importdaten ueberschreiten 1 MiB\n" if (length($result) > 1048576);
        1;
    };
    if (!$ok) {
        my $error = $@;
        $error =~ s/ at .*//s;
        $error =~ s/[\x00-\x1f\x7f]+/ /g;
        Log3($name, 1, "FHEMCMS: FUIP-Importdaten konnten nicht gelesen werden");
        return "FUIP-Import abgelehnt: $error";
    }
    return $result;
}

1;
