use strict;
use warnings;
use Test::More;
use lib './FHEM/lib';
use FHEMCMS::SatScan;

my ($sources, $sourcesError) = FHEMCMS::SatScan::sources(undef);
is_deeply($sources, [1, 2], 'default DiSEqC sources are one and two');
($sources, $sourcesError) = FHEMCMS::SatScan::sources('auto');
is_deeply($sources, [1, 2, 3, 4], 'auto probes all four sources');
($sources, $sourcesError) = FHEMCMS::SatScan::sources('1,3');
is_deeply($sources, [1, 3], 'explicit multischalter mapping accepted');
for my $invalid ('1,1', '0,2', '1,5', '', '1, 2') {
    (undef, $sourcesError) = FHEMCMS::SatScan::sources($invalid);
    ok(defined($sourcesError), 'invalid DiSEqC sources rejected');
}
my ($restricted, $restrictedError) = FHEMCMS::SatScan::new([192, 282], [1, 2]);
is($restrictedError, undef, 'restricted scan starts');
ok(!grep({ $_->{src} > 2 } @{$restricted->{queue}}), 'restricted scan never tunes other sources');

my ($state, $error) = FHEMCMS::SatScan::new([192]);
is($error, undef, 'creates Astra scan with four source probes');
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
is(scalar(@{$state->{queue}}), 4, 'retains three probes and one discovered transponder');
my ($second) = FHEMCMS::SatScan::next_transponder($state);
is($second->{src}, 2, 'probes second source without assuming its satellite');
is(FHEMCMS::SatScan::record($state, undef, undef, 'Kein Signal'), undef, 'records failed probe visibly');
is(scalar(@{$state->{warnings}}), 1, 'retains probe error');
my ($third) = FHEMCMS::SatScan::next_transponder($state);
is($third->{src}, 3, 'probes third source');
is(FHEMCMS::SatScan::record($state, undef, undef, 'Kein Signal'), undef, 'records third source failure');
my ($fourth) = FHEMCMS::SatScan::next_transponder($state);
is($fourth->{src}, 4, 'probes fourth source');
is(FHEMCMS::SatScan::record($state, undef, undef, 'Kein Signal'), undef, 'records fourth source failure');
($third) = FHEMCMS::SatScan::next_transponder($state);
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
($state, $error) = FHEMCMS::SatScan::new([282]);
is($error, undef, 'accepts Astra 28.2 East');
is_deeply([map { $_->{src} } @{$state->{queue}}], [(1, 2, 3, 4) x 3], 'checks three references on all four possible source positions');
is_deeply([map { $_->{position} } @{$state->{queue}}], [(282) x 12], 'only scans the selected satellite');
($first) = FHEMCMS::SatScan::next_transponder($state);
is_deeply($first, {src => 1, position => 282, freq => 11778, pol => 'v',
    msys => 'dvbs', mtype => 'qpsk', sr => 27500, fec => '23'}, 'uses verified Astra 28.2 reference');
for (1 .. 4) {
    is(FHEMCMS::SatScan::record($state, undef, undef, 'RTSP-SETUP: RTSP-Verbindung wurde geschlossen'),
        undef, 'failed first reference does not end satellite scan');
    ($first) = FHEMCMS::SatScan::next_transponder($state);
}
is($first->{freq}, 11225, 'continues with alternative Europe-beam reference');
is(FHEMCMS::SatScan::record($state, [$channel], [], undef), undef,
    'alternative reference can discover channels after four failures');
is((values %{$state->{channels}})[0]{position}, 282, 'retains Astra 28.2 position in found channel');
($state, $error) = FHEMCMS::SatScan::new([192, 130, 282]);
is($error, undef, 'accepts all three supported satellites');
is(scalar(@{$state->{queue}}), 20, 'schedules additional Astra 28 references without expanding unselected satellites');
(undef, $error) = FHEMCMS::SatScan::new([999]);
like($error, qr/Satellitenauswahl/, 'rejects unsupported orbital positions');
done_testing();
