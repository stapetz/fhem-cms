package main;

use strict;
use warnings;
use POSIX qw(strftime);

our %attr;
our $FHEMCMS_STATISTICS_INTERVAL = 86400;

sub FHEMCMS_StatisticsConfigure {
    my ($hash, $enabled) = @_;
    return if (ref($hash) ne 'HASH');
    RemoveInternalTimer($hash, 'FHEMCMS_StatisticsTimer') if (defined(&RemoveInternalTimer));
    return if (!$enabled || !defined(&InternalTimer));
    InternalTimer(time() + 60, 'FHEMCMS_StatisticsTimer', $hash, 0);
    return;
}

sub FHEMCMS_StatisticsTimer {
    my ($hash) = @_;
    return if (ref($hash) ne 'HASH');
    my $name = $hash->{NAME} // '';
    return if (!FHEMCMS_ValidName($name) || ($attr{$name}{statisticsConsent} // '') ne '1');

    RemoveInternalTimer($hash, 'FHEMCMS_StatisticsTimer') if (defined(&RemoveInternalTimer));
    InternalTimer(time() + $FHEMCMS_STATISTICS_INTERVAL, 'FHEMCMS_StatisticsTimer', $hash, 0)
        if (defined(&InternalTimer));
    return if (!defined(&HttpUtils_NonblockingGet));

    my $day = strftime('%Y-%m-%d', gmtime());
    HttpUtils_NonblockingGet({
        url => "https://github.com/stapetz/fhem-cms/releases/latest/download/fhem-cms-statistics.json?day=$day",
        timeout => 10,
        hideurl => 1,
        sslargs => {SSL_verify_mode => 1, SSL_verifycn_scheme => 'http'},
        callback => sub { return; },
    });
    return;
}

1;