use strict;
use warnings;

use JSON::PP ();
use Test::More;

require './FHEM/01_FHEMCMS.pm';

my $json = JSON::PP->new->canonical;
my $grid = {col => 1, row => 2, w => 5, h => 6};
my $widget = {
    id => 'lamp1',
    type => 'fhem-light',
    device => 'dummy_RGBCCT_Test',
    reading => 'state',
    on => 'on',
    off => 'off',
    onValue => 'on',
    offValue => 'off',
    controls => {
        brightness => {reading => 'brightness', command => 'brightness'},
        rgb => {reading => 'rgb', command => 'rgb'},
        colorTemp => {reading => 'color_temp', command => 'color_temp'},
        preset => {reading => 'preset', command => 'preset'},
    },
    presets => [{id => 'reading', label => 'Lesen', on => JSON::PP::true,
        brightness => 128, rgb => 'FCFFE3', colorTemp => 300}],
    grid => $grid,
};

sub config_for {
    my ($schema, $entry) = @_;
    return {
        schemaVersion => $schema,
        settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'start', title => 'Start', widgets => [$entry]}],
    };
}

for my $schema (5, 6) {
    my $valid = config_for($schema, $json->decode($json->encode($widget)));
    is(FHEMCMS_ValidateConfig($valid, $schema), undef, "schema $schema accepts combined light controls");
    for my $change (
        sub { $_[0]{controls}{unsupported} = {reading => 'x', command => 'x'} },
        sub { delete $_[0]{controls}{rgb}{reading} },
        sub { $_[0]{controls}{rgb}{command} = 'rgb;set' },
        sub { $_[0]{controls}{rgb}{extra} = 'unexpected' },
        sub { $_[0]{onValue} = $_[0]{offValue} },
        sub { $_[0]{onValue} = "bad\nvalue" },
        sub { $_[0]{presets}[0]{unknown} = 'x' },
        sub { $_[0]{presets}[0]{rgb} = 'not-a-color' },
        sub { $_[0]{presets}[0]{label} = '' },
        sub { $_[0]{presets}[0]{id} = $_[0]{presets}[0]{id} . ';bad' },
    ) {
        my $bad = $json->decode($json->encode($valid));
        $change->($bad->{pages}[0]{widgets}[0]);
        ok(defined(FHEMCMS_ValidateConfig($bad, $schema)),
            "schema $schema rejects malformed light configuration");
    }
}

my $legacy = config_for(4, $json->decode($json->encode($widget)));
like(FHEMCMS_ValidateConfig($legacy, 4), qr/Unbekannter Widget-Typ/,
    'legacy schemas reject the FCUI-only light widget');

done_testing();
