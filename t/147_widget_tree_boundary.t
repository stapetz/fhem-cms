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

my $schema7 = {
    schemaVersion => 7,
    settings => {layoutMode => 'grid', gridColumns => 12},
    navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
    pages => [{id => 'start', title => 'Start', widgets => [
        {id => 'container', type => 'fhem-container', title => 'Messwerte',
            grid => {col => 1, row => 2, w => 6, h => 5}},
        {id => 'value', type => 'fhem-value', device => 'RoomSensor', reading => 'temperature',
            grid => {col => 1, row => 2, w => 3, h => 2},
            placement => {parent => 'container', slot => 'content', order => 0},
            responsive => {phonePortrait => {hidden => JSON::PP::false}}},
    ]}],
};
is(FHEMCMS_ValidateConfig($schema7, 7), undef, 'schema 7 accepts a persisted container and child widget');
for my $change (
    {placement => {parent => 'missing', slot => 'content'}},
    {placement => {parent => 'container', slot => 'unknown'}},
    {placement => {parent => 'value', slot => 'content'}},
) {
    my $bad = $json->decode($json->encode($schema7));
    $bad->{pages}[0]{widgets}[1]{placement} = $change->{placement};
    ok(defined(FHEMCMS_ValidateConfig($bad, 7)), 'schema 7 rejects invalid tree references');
}
my $unsupported = $json->decode($json->encode($schema7));
ok(defined(FHEMCMS_ValidateConfig($unsupported, 6)), 'schema 6 remains strict when it sees schema 7 data');

done_testing();
