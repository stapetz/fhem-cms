use strict;
use warnings;
use Test::More;

require './FHEM/01_FHEMCMS.pm';

sub config_for {
    my ($schema, $widget) = @_;
    return {
        schemaVersion => $schema,
        settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'start', title => 'Start', widgets => [$widget]}],
    };
}

my $widget = {id => 'network', type => 'network-map', grid => {col => 1, row => 2, w => 8, h => 7}};
for my $schema (5, 6, 7) {
    my $config = config_for($schema, {%{$widget}});
    is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema accepts a network map without a FHEM device");
    my $extra = config_for($schema, {%{$widget}, scanSubnet => '192.168.1.0/24'});
    like(FHEMCMS_ValidateConfig($extra, $schema), qr/Unbekanntes Feld 'scanSubnet'/,
        "schema $schema rejects scanner settings on the map widget");
}

my $legacy = config_for(4, {%{$widget}});
like(FHEMCMS_ValidateConfig($legacy, 4), qr/Unbekannter Widget-Typ/,
    'legacy schemas reject the FCUI-only network map');

done_testing();