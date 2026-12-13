use strict;
use warnings;
use Test::More;

our (%attr, %defs, $FHEMCMS_VERSION);
my (%timers, @requests);

sub InternalTimer {
    my (undef, $callback, $data) = @_;
    $timers{$data->{NAME}} = $callback;
}

sub RemoveInternalTimer {
    my ($data) = @_;
    delete($timers{$data->{NAME}}) if (ref($data) eq 'HASH');
}

sub HttpUtils_NonblockingGet { push(@requests, $_[0]); }
sub Log3 { return; }
sub CommandAttr {
    my (undef, $definition) = @_;
    my ($name, $attribute, $value) = split(/\s+/, $definition, 3);
    my $error = FHEMCMS_Attr('set', $name, $attribute, $value);
    return $error if (defined($error));
    $attr{$name}{$attribute} = $value;
    return undef;
}

require './FHEM/01_FHEMCMS.pm';

my $hash = {NAME => 'CMS'};
$defs{CMS} = $hash;
my $module = {};
FHEMCMS_Initialize($module);
like($module->{AttrList}, qr/statisticsConsent:0,1/, 'registers the consent attribute');
is(FHEMCMS_Get($hash, 'CMS', 'statisticsconsent'), 'unset', 'consent is unset by default');
is(FHEMCMS_Attr('set', 'CMS', 'statisticsConsent', 'yes'), 'statisticsConsent erwartet 0 oder 1',
    'rejects invalid attribute values');

is(FHEMCMS_Set($hash, 'CMS', 'statisticsconsent', '1'), undef, 'accepts explicit opt-in');
is($attr{CMS}{statisticsConsent}, '1', 'persists opt-in on the CMS device');
is(FHEMCMS_Get($hash, 'CMS', 'statisticsconsent'), '1', 'reports accepted consent');
is($timers{CMS}, 'FHEMCMS_StatisticsTimer', 'schedules the first request after opt-in');

FHEMCMS_StatisticsTimer($hash);
is(scalar(@requests), 1, 'sends one request only after opt-in');
like($requests[0]{url}, qr{\Ahttps://github\.com/stapetz/fhem-cms/releases/latest/download/fhem-cms-statistics\.json\?day=\d{4}-\d{2}-\d{2}\z},
    'requests only the static counter asset and a cache-busting day');
ok($requests[0]{hideurl}, 'hides the request URL from FHEM logs');
is($requests[0]{timeout}, 10, 'uses a bounded timeout');

is(FHEMCMS_Set($hash, 'CMS', 'statisticsconsent', '0'), undef, 'accepts opt-out');
is(FHEMCMS_Get($hash, 'CMS', 'statisticsconsent'), '0', 'reports declined consent');
ok(!exists($timers{CMS}), 'cancels the timer after opt-out');
FHEMCMS_StatisticsTimer($hash);
is(scalar(@requests), 1, 'does not send after opt-out');
like(FHEMCMS_Set($hash, 'CMS', 'statisticsconsent', '2'), qr/Ungueltiger Wert/, 'rejects invalid set values');

delete($attr{CMS}{statisticsConsent});
is(FHEMCMS_Get($hash, 'CMS', 'statisticsconsent'), 'unset', 'deleting consent restores the unconfigured state');
FHEMCMS_Undef($hash);
ok(!exists($timers{CMS}), 'removes pending timers when the CMS device is undefined');

open(my $helpFile, '<', 'FHEM/01_FHEMCMS.pm') or die "Cannot read CMS device help: $!";
my $help = do { local $/; <$helpFile> };
close($helpFile) or die "Cannot close CMS device help: $!";
my ($englishHelp) = $help =~ /=begin html\n(.*?)\n=end html/s;
my ($germanHelp) = $help =~ /=begin html_DE(.*?)=end html_DE/s;
like($englishHelp, qr/Optional usage statistics are disabled by default/,
    'English device help documents default-off statistics');
like($englishHelp, qr/prioritize improvements that benefit the FHEM community/,
    'English device help explains the positive purpose of the statistics');
like($englishHelp, qr/read-only Network Map/,
    'English device help documents the read-only Network Map');
like($englishHelp, qr{https://forum\.fhem\.de/index\.php\?topic=145824\.0},
    'English device help links the FHEM forum thread');
like($germanHelp, qr/<code>set &lt;name&gt; statisticsconsent 1\|0<\/code>/,
    'device help documents the consent set command');
like($germanHelp, qr/<code>get &lt;name&gt; statisticsconsent<\/code>/,
    'device help documents how to inspect consent');
like($germanHelp, qr/statisticsConsent 0\|1/,
    'device help documents the default-off attribute');
like($germanHelp, qr/Browser-Sprache/,
    'device help clarifies that language comes from FHEM rather than the browser');
like($germanHelp, qr/attr global language DE/,
    'device help documents the global German language setting');
like($germanHelp, qr/Netzwerkkarte/,
    'device help documents the Network Map widget and its data-limited state');
like($germanHelp, qr{https://forum\.fhem\.de/index\.php\?topic=145824\.0},
    'German device help links the FHEM forum thread');

done_testing();