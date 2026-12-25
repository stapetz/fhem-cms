use strict;
use warnings;
use Test::More;
use lib './FHEM/lib';
use FHEMCMS::SatScan;

my ($state, $error) = FHEMCMS::SatScan::new([192]);
is($error, undef, 'creates Astra scan with two source probes');
my ($first, $nextError) = FHEMCMS::SatScan::next_transponder($state);
is_deeply($first, {src => 1, position => 192, freq => 11494, pol => 'h',
    msys => 'dvbs2', mtype => '8psk', sr => 22000, fec => '23'}, 'starts at first source and reference transponder');
(undef, $nextError) = FHEMCMS::SatScan::next_transponder($state);
like($nextError, qr/bereits/, 'does not schedule overlapping transponders');
my $channel = {name => 'Test', serviceId => 42, kind => 'tv', pmt => 100, vpid => 101, apid => 102};
my $nit = {freq => 11500, pol => 'v', msys => 'dvbs2', mtype => '8psk',
    sr => 22000, position => 192, east => 1, transportId => 123, networkId => 1};
is(FHEMCMS::SatScan::record($state, [$channel], [$nit, $nit], undef), undef, 'records result and deduplicates NIT');
is(scalar(keys %{$state->{channels}}), 1, 'keeps one confirmed sender');
is(scalar(@{$state->{queue}}), 2, 'retains second probe and one discovered transponder');
my ($second) = FHEMCMS::SatScan::next_transponder($state);
is($second->{src}, 2, 'probes second source without assuming its satellite');
is(FHEMCMS::SatScan::record($state, undef, undef, 'Kein Signal'), undef, 'records failed probe visibly');
is(scalar(@{$state->{warnings}}), 1, 'retains probe error');
my ($third) = FHEMCMS::SatScan::next_transponder($state);
is($third->{freq}, 11500, 'queues NIT-derived tuning parameters');
is($third->{src}, 1, 'NIT-derived transponder retains confirmed source');
my $invalid = {%{$channel}, apid => 8191};
like(FHEMCMS::SatScan::record($state, [$invalid], [], undef), qr/PID/, 'rejects invalid sender before state changes');
ok($state->{active}, 'failed validation keeps active job unchanged');
like(FHEMCMS::SatScan::record($state, [$channel], [{%{$nit}, position => []}], undef),
    qr/NIT-Transponder/, 'rejects malformed NIT without changing active job');
is(scalar(keys %{$state->{channels}}), 1, 'malformed NIT does not partially record channels');
is(FHEMCMS::SatScan::record($state, [$channel], [$nit], undef), undef, 'accepts corrected result');
is(scalar(@{$state->{queue}}), 0, 'does not requeue previously seen NIT data');
(my $done, $nextError) = FHEMCMS::SatScan::next_transponder($state);
ok(!defined($done) && !defined($nextError), 'finishes when all queued transponders were processed');
(undef, $error) = FHEMCMS::SatScan::new([192, 192]);
like($error, qr/Doppelte/, 'rejects duplicate satellite selection');
($state, $error) = FHEMCMS::SatScan::new([130]);
($first, $nextError) = FHEMCMS::SatScan::next_transponder($state);
is_deeply($first, {src => 1, position => 130, freq => 11054, pol => 'h',
    msys => 'dvbs', mtype => 'qpsk', sr => 27500, fec => '56'}, 'uses DVB-S/QPSK for Hotbird reference');
done_testing();
