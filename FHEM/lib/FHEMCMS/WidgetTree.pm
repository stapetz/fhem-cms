package main;

use strict;
use warnings;
use File::Basename ();
use File::Spec ();
use JSON::PP ();

my $contract_file = File::Spec->catfile(
    File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'widget-tree-contract.json');
open(my $contract_fh, '<:raw', $contract_file) or die "Widget-Verbundvertrag nicht lesbar: $!\n";
my $contract = JSON::PP->new->utf8->decode(do { local $/; <$contract_fh> });
close($contract_fh) or die "Widget-Verbundvertrag nicht schliessbar: $!\n";
my $limits = $contract->{limits};
my $id = qr/\A[A-Za-z0-9_-]{1,$limits->{idLength}}\z/;
my $json = JSON::PP->new->canonical->allow_nonref;

sub FHEMCMS_WidgetTreeSlots {
    my ($type) = @_;
    return [] if (!defined($type) || ref($type) || !exists($contract->{slots}{$type}));
    return [map { +{%{$_}} } @{$contract->{slots}{$type}}];
}

# Internal structural contract only; this does not validate leaf configuration or enable a schema.
sub FHEMCMS_ValidateWidgetTree {
    my ($widgets) = @_;
    return 'Widget-Verbund benoetigt eine Liste mit hoechstens 200 Widgets'
        if (ref($widgets) ne 'ARRAY' || @{$widgets} > $limits->{widgets});
    my $is_string = sub { defined($_[0]) && !ref($_[0]) && $json->encode($_[0]) =~ /\A"/ };
    my $is_order = sub {
        my ($value) = @_;
        return defined($value) && !ref($value) && $json->encode($value) =~ /\A(?:0|[1-9][0-9]*)\z/
            && $value <= $limits->{order};
    };
    my $only = sub {
        my ($value, @keys) = @_;
        return 0 if (ref($value) ne 'HASH');
        my %allowed = map { $_ => 1 } @keys;
        return !grep { !$allowed{$_} } keys %{$value};
    };
    my (%nodes, $rules, $regex);
    my $bytes = 2;
    for my $widget (@{$widgets}) {
        return 'Ungueltige oder doppelte Widget-ID oder ungueltiger Typ im Verbund'
            if (ref($widget) ne 'HASH' || !$is_string->($widget->{id}) || $widget->{id} !~ $id
                || $widget->{id} eq '__nav' || exists($nodes{$widget->{id}})
                || !$is_string->($widget->{type}) || $widget->{type} !~ $id);
        $bytes += length(JSON::PP->new->utf8->encode($widget)) + (keys(%nodes) ? 1 : 0);
        return 'Widget-Verbund ist zu gross (maximal 1 MiB)' if ($bytes > $limits->{bytes});
        return 'Elternzuordnung nur ueber placement, keine parallelen Kinderlisten'
            if (exists($widget->{children}) || exists($widget->{parent}));
        if (exists($widget->{placement})) {
            my $p = $widget->{placement};
            return 'Ungueltige Inhaltsflaechen-Zuordnung'
                if (!$only->($p, qw(parent slot order size position))
                    || (exists($p->{order}) && !$is_order->($p->{order}))
                    || (exists($p->{parent}) != exists($p->{slot}))
                    || (exists($p->{parent}) && (!$is_string->($p->{parent}) || $p->{parent} !~ $id
                        || !$is_string->($p->{slot}) || $p->{slot} !~ $id))
                    || (exists($p->{size}) && (!exists($p->{parent})
                        || !$only->($p->{size}, qw(width height)) || keys(%{$p->{size}}) != 2
                        || !$is_order->($p->{size}{width}) || $p->{size}{width} < 1 || $p->{size}{width} > 12
                        || !$is_order->($p->{size}{height}) || $p->{size}{height} < 40 || $p->{size}{height} > 2000))
                    || (exists($p->{position}) && (!exists($p->{parent}) || !exists($p->{size})
                        || !$only->($p->{position}, qw(x y)) || keys(%{$p->{position}}) != 2
                        || !$is_order->($p->{position}{x}) || $p->{position}{x} > 2000
                        || !$is_order->($p->{position}{y}) || $p->{position}{y} > 2000)));
        }
        if (exists($widget->{responsive})) {
            my $r = $widget->{responsive};
            return 'Ungueltige Hochformat-Darstellung'
                if (!$only->($r, 'phonePortrait') || !$only->($r->{phonePortrait}, qw(hidden order)));
            my $p = $r->{phonePortrait};
            return 'Ungueltige Hochformat-Darstellung'
                if ((exists($p->{hidden}) && !JSON::PP::is_bool($p->{hidden}))
                    || (exists($p->{order}) && !$is_order->($p->{order})));
        }
        my @conditions;
        if (exists($widget->{visibility})) {
            my $v = $widget->{visibility};
            return 'Ungueltige Sichtbarkeitsbedingung'
                if (!$only->($v, qw(condition mode)) || keys(%{$v}) != 2
                    || !$is_string->($v->{mode}) || $v->{mode} !~ /\A(?:collapse|keep-space)\z/);
            my $error = FHEMCMS_ValidateCondition($v->{condition});
            return $error if (defined($error));
            push(@conditions, $v->{condition});
        }
        if ($widget->{type} =~ /\A(?:text|fhem-html)\z/ && $is_string->($widget->{html})) {
            my ($markup_conditions, $error) = FHEMCMS_MarkupConditions($widget->{html});
            return $error if (defined($error));
            push(@conditions, @{$markup_conditions});
        }
        for my $condition (@conditions) {
            $rules += @{$condition->{rules}};
            $regex += length($_->{value}) for grep { $_->{operator} eq 'regex' } @{$condition->{rules}};
        }
        return 'Zu viele Bedingungsregeln oder zu aufwendige regulaere Ausdruecke im Widget-Verbund'
            if (($rules // 0) > $limits->{rules} || ($regex // 0) > $limits->{regex});
        $nodes{$widget->{id}} = $widget;
    }
    for my $widget (@{$widgets}) {
        my %seen = ($widget->{id} => 1);
        my $depth = 0;
        my $current = $widget;
        while (exists($current->{placement}) && exists($current->{placement}{parent})) {
            my $p = $current->{placement};
            my $parent = $nodes{$p->{parent}};
            return 'Unbekanntes Elternwidget oder nicht unterstuetzte Inhaltsflaeche'
                if (!$parent || !grep { $_->{id} eq $p->{slot} } @{FHEMCMS_WidgetTreeSlots($parent->{type})});
            return 'Zyklus im Widget-Verbund' if ($seen{$parent->{id}}++);
            return 'Widget-Verbund ist tiefer als 16 Ebenen' if (++$depth > $limits->{depth});
            $current = $parent;
        }
    }
    return undef;
}

1;
