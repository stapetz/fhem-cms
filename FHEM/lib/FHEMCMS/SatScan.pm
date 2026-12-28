package FHEMCMS::SatScan;

use strict;
use warnings;
use JSON::PP ();
use File::Basename ();
use File::Spec ();
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'SatPsi.pm');

sub sources {
    my ($value) = @_;
    $value //= '1,2';
    return ([1 .. 4], undef) if (!ref($value) && $value eq 'auto');
    return (undef, 'diseqcSources erwartet eindeutige Quellen 1 bis 4 oder auto')
        if (ref($value) || $value !~ /\A[1-4](?:,[1-4]){0,3}\z/);
    my @sources = split(/,/, $value);
    my %seen;
    return (undef, 'diseqcSources enthaelt doppelte Quellen') if (grep { $seen{$_}++ } @sources);
    return ([map { 0 + $_ } @sources], undef);
}

sub new {
    my ($positions, $sources) = @_;
    $sources //= [1 .. 4];
    return (undef, 'Ungueltige DiSEqC-Quellen') if (ref($sources) ne 'ARRAY' || !@{$sources}
        || @{$sources} > 4 || grep { !defined($_) || ref($_) || $_ !~ /\A[1-4]\z/ } @{$sources});
    my %sourceSeen;
    return (undef, 'Doppelte DiSEqC-Quelle') if (grep { $sourceSeen{$_}++ } @{$sources});
    return (undef, 'Ungueltige Satellitenauswahl')
        if (ref($positions) ne 'ARRAY' || !@{$positions} || @{$positions} > 3
            || grep { !defined($_) || ref($_) || $_ !~ /\A(?:192|130|282)\z/ } @{$positions});
    my %selected;
    return (undef, 'Doppelte Satellitenauswahl') if (grep { $selected{$_}++ } @{$positions});
    my %reference = (
        192 => {freq => 11494, pol => 'h', msys => 'dvbs2', mtype => '8psk', sr => 22000, fec => '23'},
        130 => {freq => 11054, pol => 'h', msys => 'dvbs', mtype => 'qpsk', sr => 27500, fec => '56'},
        282 => {freq => 11778, pol => 'v', msys => 'dvbs', mtype => 'qpsk', sr => 27500, fec => '23'},
    );
    my @queue;
    for my $position (@{$positions}) {
        push(@queue, map { {%{$reference{$position}}, src => $_, position => 0 + $position} } @{$sources});
        if ($position == 282) {
            for my $alternative (
                {freq => 11225, pol => 'h', msys => 'dvbs', mtype => 'qpsk', sr => 27500, fec => '23'},
                {freq => 10773.3, pol => 'h', msys => 'dvbs2', mtype => '8psk', sr => 23000, fec => '34'},
            ) {
                push(@queue, map { {%{$alternative}, src => $_, position => 282} } @{$sources});
            }
        }
    }
    my %known = map { join(':', @{$_}{qw(src position freq pol msys mtype sr)}) => 1 } @queue;
    return ({queue => \@queue, seen => {}, known => \%known, channels => {}, completed => 0, successful => 0, failed => 0,
        warnings => [], positions => \%selected}, undef);
}

sub next_transponder {
    my ($state) = @_;
    return (undef, 'Ungueltiger Suchlaufzustand') if (ref($state) ne 'HASH' || ref($state->{queue}) ne 'ARRAY');
    return (undef, 'Ein Transponder wird bereits gesucht') if ($state->{active});
    while (@{$state->{queue}}) {
        my $item = shift(@{$state->{queue}});
        my $key = join(':', @{$item}{qw(src position freq pol msys mtype sr)});
        next if ($state->{seen}{$key}++);
        $state->{active} = $item;
        return ($item, undef);
    }
    return (undef, undef);
}

sub record {
    my ($state, $channels, $transponders, $error) = @_;
    return 'Kein aktiver Suchlauf' if (ref($state) ne 'HASH' || ref($state->{active}) ne 'HASH');
    my $active = $state->{active};
    if (defined($error)) {
        return 'Ungueltige Suchlaufmeldung' if (ref($error) || length($error) > 1024);
        delete($state->{active});
        $state->{completed}++;
        $state->{failed}++;
        push(@{$state->{warnings}}, {transponder => $active, error => $error});
        return undef;
    }
    return 'Ungueltige Suchlaufergebnisse'
        if (ref($channels) ne 'ARRAY' || @{$channels} > 1024
            || ref($transponders) ne 'ARRAY' || @{$transponders} > 1024);
    my (%found, @additional, %known, %candidates, %invalidate);
    my %queued = map { join(':', @{$_}{qw(src position freq pol msys mtype sr)}) => $_ } @{$state->{queue}};
    for my $channel (@{$channels}) {
        return 'Ungueltiger gefundener Sender' if (ref($channel) ne 'HASH'
            || !defined($channel->{serviceId}) || ref($channel->{serviceId})
            || $channel->{serviceId} !~ /\A[1-9][0-9]{0,4}\z/ || $channel->{serviceId} > 65535
            || !defined($channel->{name}) || ref($channel->{name}) || $channel->{name} !~ /\S/
            || length($channel->{name}) > 256 || $channel->{name} =~ /[\x00-\x1f\x7f]/
            || !defined($channel->{kind}) || ref($channel->{kind}) || $channel->{kind} !~ /\A(?:tv|radio|data)\z/);
        my $metadataError = FHEMCMS::SatPsi::metadata_error($channel);
        return $metadataError if (defined($metadataError));
        my @pids = ('pmt');
        push(@pids, 'apid') if (exists($channel->{apid}) || !$channel->{encrypted} && $channel->{kind} ne 'data');
        push(@pids, 'vpid') if (exists($channel->{vpid}) || !$channel->{encrypted} && $channel->{kind} eq 'tv');
        my %pidSeen;
        for my $field (@pids) {
            my $pid = $channel->{$field};
            return 'Ungueltige Sender-PID' if (!defined($pid) || ref($pid)
                || $pid !~ /\A[1-9][0-9]{0,3}\z/ || $pid > 8190 || $pidSeen{$pid}++);
        }
        return 'Ungueltige Video-PID fuer Radio' if ($channel->{kind} eq 'radio' && exists($channel->{vpid}));
        my $key = join(':', @{$active}{qw(src position freq pol)}, $channel->{serviceId});
        return 'Doppelter gefundener Sender' if (exists($found{$key}));
        my %tuning = %{$active};
        delete @tuning{qw(expectedTransportId expectedNetworkId)};
        $found{$key} = {%{$channel}, %tuning};
    }
    for my $item (@{$transponders}) {
        return 'Ungueltiger NIT-Transponder' if (ref($item) ne 'HASH');
        return 'Ungueltige NIT-FEC' if (exists($item->{fec}) && (!defined($item->{fec})
            || ref($item->{fec}) || $item->{fec} !~ /\A(?:12|23|34|56|78|89|910)\z/));
        return 'Ungueltiger NIT-Transponder' if (grep {
            !defined($item->{$_}) || ref($item->{$_})
        } qw(freq pol msys mtype sr position east));
        return 'Ungueltiger NIT-Transponder' if ($item->{position} !~ /\A[0-9]{1,4}\z/
            || $item->{east} !~ /\A[01]\z/);
        next if (!($item->{east} // 0) || ($item->{position} // 0) != $active->{position});
        next if (($item->{pol} // '') !~ /\A[hv]\z/ || ($item->{msys} // '') !~ /\A(?:dvbs|dvbs2)\z/
            || ($item->{mtype} // '') !~ /\A(?:qpsk|8psk)\z/);
        return 'Ungueltige NIT-Frequenz' if (!defined($item->{freq}) || ref($item->{freq})
            || $item->{freq} !~ /\A1[0-2][0-9]{3}(?:\.[0-9]{1,3})?\z/);
        return 'Ungueltige NIT-Symbolrate' if (!defined($item->{sr}) || ref($item->{sr})
            || $item->{sr} !~ /\A[1-9][0-9]{3,4}\z/);
        for my $field (qw(transportId networkId)) {
            return 'Ungueltige NIT-Kennung' if (exists($item->{$field})
                && (!defined($item->{$field}) || ref($item->{$field})
                    || $item->{$field} !~ /\A[0-9]{1,5}\z/ || $item->{$field} > 65535));
        }
        my $candidate = {(map { $_ => $item->{$_} } qw(freq pol msys mtype sr)),
            (defined($item->{fec}) ? (fec => $item->{fec}) : ()),
            (defined($item->{transportId}) && defined($item->{networkId})
                ? (expectedTransportId => 0 + $item->{transportId}, expectedNetworkId => 0 + $item->{networkId}) : ()),
            src => $active->{src}, position => $active->{position}};
        my $key = join(':', @{$candidate}{qw(src position freq pol msys mtype sr)});
        if ($state->{known}{$key}) {
            my $previous = $queued{$key};
            if ($previous && defined($previous->{expectedTransportId})
                && (!defined($candidate->{expectedTransportId})
                    || $candidate->{expectedTransportId} != $previous->{expectedTransportId}
                    || $candidate->{expectedNetworkId} != $previous->{expectedNetworkId})) {
                $invalidate{$key} = 1;
            }
            next;
        }
        if ($known{$key}++) {
            my $previous = $candidates{$key};
            if (!defined($candidate->{expectedTransportId}) || !defined($previous->{expectedTransportId})
                || $candidate->{expectedTransportId} != $previous->{expectedTransportId}
                || $candidate->{expectedNetworkId} != $previous->{expectedNetworkId}) {
                delete @{$previous}{qw(expectedTransportId expectedNetworkId)};
            }
            next;
        }
        $candidates{$key} = $candidate;
        push(@additional, $candidate);
    }
    return 'Zu viele Transponder im SAT>IP-Suchlauf'
        if (scalar(keys(%{$state->{known}})) + @additional > 512);
    my $newChannels = scalar(grep { !exists($state->{channels}{$_}) } keys %found);
    return 'Zu viele Sender im SAT>IP-Suchlauf'
        if (scalar(keys(%{$state->{channels}})) + $newChannels > 10000);
    delete($state->{active});
    $state->{completed}++;
    $state->{successful}++;
    @{$state->{channels}}{keys %found} = values %found;
    @{$state->{known}}{keys %known} = (1) x keys(%known);
    for my $key (keys %invalidate) {
        delete @{$queued{$key}}{qw(expectedTransportId expectedNetworkId)};
    }
    push(@{$state->{queue}}, @additional);
    return undef;
}

1;
