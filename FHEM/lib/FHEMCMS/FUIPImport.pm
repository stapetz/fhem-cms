package main;

use strict;
use warnings;
use Scalar::Util qw(reftype blessed refaddr);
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
            if ($key eq 'device' || $key eq 'reading') {
                my @names;
                for my $entry (@$value) {
                    my $text = FHEMCMS_FuipText($entry, 128, $key);
                    die "Ungueltige FUIP-Mehrfachbindung ($key)\n"
                        if (!defined($text) || $text !~ /\A[A-Za-z0-9_.-]{1,128}\z/);
                    push @names, $text;
                }
                $fields{$key eq 'device' ? 'devices' : 'readings'} = \@names;
            }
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
    if (($object->{class} // blessed($object) // '') eq 'FUIP::View::ReadingsList') {
        $fields{tableReview} = JSON::PP::true if (defined($object->{value}) && (ref($object->{value}) || $object->{value} ne '')
            || (ref($object->{detail}) eq 'ARRAY' && grep { !ref($_) && $_ eq 'timestamp' } @{$object->{detail}}));
    }
    if (exists($object->{html})) {
        my $html = $object->{html};
        die "Ungueltiger FUIP-HTML-Quelltext\n" if (!defined($html) || ref($html)
            || length($html) > 50000 || $html =~ /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/);
        $fields{html} = $html;
    }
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
        my $viewBytes = 0;
        my $batterySources;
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
                my @pending = map { [$_, [], {}] } @{$cell->{views}};
                while (@pending) {
                    my ($view, $ancestors, $overrides) = @{shift @pending};
                    die "Maximal 200 FUIP-Views pro Seite\n" if (++$count > 200);
                    die "Ungueltige FUIP-View\n" if (!FHEMCMS_FuipHash($view));
                    my $class = blessed($view) // $view->{class} // '';
                    die "Ungueltiger FUIP-Viewtyp\n" if (ref($class)
                        || $class !~ /\AFUIP::(?:View::)?[A-Za-z0-9_]{1,64}\z/);
                    my $fields = FHEMCMS_FuipFields($view);
                    $fields->{$_} = $overrides->{$_} for keys %$overrides;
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
                    if ($class eq 'FUIP::ViewTemplInstance' && !$fields->{sysid}) {
                        my $template = $view->{viewtemplate};
                        if (FHEMCMS_FuipHash($template) && ref($template->{views}) eq 'ARRAY'
                            && (!defined($template->{sysid}) || (!ref($template->{sysid})
                                && $template->{sysid} =~ /\A(?:|local|<inherit>)\z/))
                            && ref($template->{variables}) eq 'ARRAY' && @{$template->{variables}} <= 200) {
                            my $address = refaddr($template);
                            die "Zyklische FUIP-Vorlage\n" if (grep { $_ == $address } @$ancestors);
                            die "Zu grosse FUIP-Vorlage\n" if (@{$template->{views}} > 200 || @$ancestors >= 10);
                            my @patches = map { {} } @{$template->{views}};
                            my $supported = 1;
                            for my $variable (@{$template->{variables}}) {
                                if (!FHEMCMS_FuipHash($variable) || ref($variable->{fields}) ne 'ARRAY'
                                    || @{$variable->{fields}} > 200 || !defined($variable->{name})
                                    || ref($variable->{name}) || $variable->{name} !~ /\A[A-Za-z0-9_.-]{1,128}\z/
                                    || !exists($view->{$variable->{name}}) || ref($view->{$variable->{name}})) {
                                    $supported = 0; last;
                                }
                                for my $path (@{$variable->{fields}}) {
                                    if (ref($path) || !defined($path) || $path !~ /\Aviews-([0-9]{1,3})-(title|label|text|device|reading|temperature|humidity|desiredTemp|measuredTemp|set|option|desiredSet|unit)(?:-(device|reading))?\z/
                                        || $1 >= @patches) { $supported = 0; last; }
                                    my ($index, $key, $binding) = ($1, $2, $3);
                                    if ($binding) {
                                        my $original = $patches[$index]{$key} // $template->{views}[$index]{$key} // {};
                                        if (!FHEMCMS_FuipHash($original)) { $supported = 0; last; }
                                        $patches[$index]{$key} = { %$original, $binding => $view->{$variable->{name}} };
                                    } else {
                                        $patches[$index]{$key} = $view->{$variable->{name}};
                                    }
                                }
                                last if (!$supported);
                            }
                            if ($supported) {
                                unshift @pending, map { [$template->{views}[$_], [@$ancestors, $address],
                                    FHEMCMS_FuipFields($patches[$_])] } 0 .. $#patches;
                                $count--;
                                next;
                            }
                        }
                    }
                    if ($class eq 'FUIP::View::Batteries' && !$fields->{sysid}) {
                        my $excluded = $view->{exclude} // [];
                        die "Ungueltige FUIP-Batterieauswahl\n" if (ref($excluded) ne 'ARRAY' || @$excluded > 200);
                        die "Ungueltiger FUIP-Batterieausschluss\n" if (grep { ref($_) || !FHEMCMS_ValidName($_) } @$excluded);
                        my %excluded = map { ($_ => 1) } @$excluded;
                        my @rows;
                        my $filter = FHEMCMS_FuipText($view->{deviceFilter}, 128) // 'all';
                        die "Ungueltiger FUIP-Batteriefilter\n" if ($filter !~ /\A(?:all|battery)\z/);
                        if (!defined($batterySources)) {
                            $batterySources = [];
                            my $visited = 0;
                            for my $device (sort keys %main::defs) {
                                die "Zu viele Devices fuer FUIP-Batterieanalyse\n" if (++$visited > 3000);
                                next if (!FHEMCMS_ValidName($device)
                                    || (defined($main::FW_chash) && !Authorized($main::FW_chash, 'devicename', $device)));
                                my $definition = $main::defs{$device};
                                next if (ref($definition) ne 'HASH' || ref($definition->{READINGS}) ne 'HASH');
                                my $attributes = $main::attr{$device};
                                next if (ref($attributes) eq 'HASH' && ($attributes->{ignore} // '0') ne '0');
                                my @readings = grep { exists($definition->{READINGS}{$_}) } qw(battery batteryLevel batVoltage batteryPercent);
                                my $hasBattery = @readings ? 1 : 0;
                                push @readings, 'Activity' if (exists($definition->{READINGS}{Activity}));
                                push @$batterySources, { device => $device, readings => \@readings, battery => $hasBattery } if (@readings);
                            }
                        }
                        for my $source (@$batterySources) {
                            next if ($excluded{$source->{device}} || ($filter eq 'battery' && !$source->{battery}));
                            for my $reading (@{$source->{readings}}) {
                                push @rows, { device => $source->{device}, reading => $reading };
                                die "Zu viele FUIP-Batteriereadings\n" if (@rows > 200);
                            }
                        }
                        $fields->{rows} = \@rows;
                    }
                    my $projected = { class => $class, fields => $fields };
                    $viewBytes += length(JSON::PP->new->utf8->encode($projected));
                    die "FUIP-Importdaten ueberschreiten 1 MiB\n" if ($viewBytes > 1048576);
                    push @views, $projected;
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
            my $extension = $main::data{FWEXT}{"/$prefix"};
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
