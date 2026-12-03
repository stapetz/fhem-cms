use strict;
use warnings;

use JSON::PP ();
use Test::More;

require './FHEM/01_FHEMCMS.pm';

my $json = JSON::PP->new->canonical;
for my $schema (5, 6) {
    my $config = {
        schemaVersion => $schema,
        settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'start', title => 'Start', widgets => [
            {id => 'text', type => 'text', html => '<p>Text</p>', grid => {col => 1, row => 2, w => 6, h => 2}},
        ]}],
    };
    is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema retains flat text widgets");
    for my $change (
        {type => 'fhem-container'},
        {placement => {order => 1}},
        {placement => {parent => 'other', slot => 'content'}},
        {responsive => {phonePortrait => {hidden => JSON::PP::true}}},
    ) {
        my $bad = $json->decode($json->encode($config));
        @{$bad->{pages}[0]{widgets}[0]}{keys %{$change}} = values %{$change};
        ok(defined(FHEMCMS_ValidateConfig($bad, $schema)),
            "schema $schema refuses pilot data rather than losing hierarchy");
    }
}

done_testing();
