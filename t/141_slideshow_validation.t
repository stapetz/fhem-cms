use strict;
use warnings;

use JSON::PP ();
use Test::More;

require './FHEM/01_FHEMCMS.pm';

my $json = JSON::PP->new->canonical;
my $widget = {
    id => 'slideshow', type => 'fhem-slideshow',
    source => {mode => 'files', ids => ['a' x 32], order => 'manual'},
    fit => 'cover', background => 'transparent', autoplay => JSON::PP::true,
    interval => 10, transition => 'fade', arrows => JSON::PP::true, dots => JSON::PP::false,
    grid => {col => 1, row => 2, w => 5, h => 6},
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
    is(FHEMCMS_ValidateConfig($valid, $schema), undef, "schema $schema accepts slideshow");
    for my $change (
        sub { $_[0]{source}{ids} = ['../outside.png'] },
        sub { $_[0]{source}{extra} = 1 },
        sub { $_[0]{fit} = 'stretch' },
        sub { $_[0]{background} = 'url(https://example.test/)' },
        sub { $_[0]{autoplay} = 1 },
        sub { $_[0]{interval} = 0 },
        sub { $_[0]{interval} = 3601 },
        sub { $_[0]{interval} = '10' },
        sub { $_[0]{transition} = 'unknown' },
        sub { $_[0]{arrows} = undef },
        sub { delete $_[0]{dots} },
        sub { $_[0]{extra} = 1 },
    ) {
        my $bad = $json->decode($json->encode($valid));
        $change->($bad->{pages}[0]{widgets}[0]);
        ok(defined(FHEMCMS_ValidateConfig($bad, $schema)), "schema $schema rejects malformed slideshow");
    }
    if ($schema == 6) {
        my $freeform = $json->decode($json->encode($valid));
        my $page = $freeform->{pages}[0];
        $page->{layoutMode} = 'freeform';
        $page->{canvas} = {width => 800, height => 600};
        delete $page->{widgets}[0]{grid};
        $page->{widgets}[0]{rect} = {x => 20, y => 80, w => 300, h => 200};
        is(FHEMCMS_ValidateConfig($freeform, $schema), undef, "schema $schema accepts freeform slideshow");
    }
}

like(FHEMCMS_ValidateConfig(config_for(4, $widget), 4), qr/Unbekannter Widget-Typ/,
    'legacy schema rejects slideshow');

done_testing();
