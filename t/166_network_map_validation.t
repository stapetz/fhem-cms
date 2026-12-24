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

my $widget = {id => 'network', type => 'network-map', subnet => '', grid => {col => 1, row => 2, w => 8, h => 7}};
for my $schema (5, 6, 7) {
    my $config = config_for($schema, {%{$widget}});
    is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema accepts a network map without a FHEM device");
    $config = config_for($schema, {%{$widget},subnet => '192.168.1.0/24'});
    is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema accepts a private network scope");
    $config = config_for($schema, {%{$widget},subnet => '8.8.8.0/24'});
    like(FHEMCMS_ValidateConfig($config, $schema), qr/Ungueltiger Netzwerk-Scanbereich/,
        "schema $schema rejects a public network scope");
    my $extra = config_for($schema, {%{$widget}, scanSubnet => '192.168.1.0/24'});
    like(FHEMCMS_ValidateConfig($extra, $schema), qr/Unbekanntes Feld 'scanSubnet'/,
        "schema $schema rejects scanner settings on the map widget");
    for my $primary ('source', 'id:AA:00:00:00:00:01', 'mesh:FritzBox_Smart:landevice123', 'mac:AA:00:00:00:00:01') {
        $config = config_for($schema, {%{$widget}, primaryDevice => $primary});
        is(FHEMCMS_ValidateConfig($config, $schema), undef, "schema $schema accepts primary device $primary");
    }
    for my $primary ('', 'source-extra', 'mesh:bad device:landevice1', "id:bad\nname", 'id:' . ('a' x 65), []) {
        $config = config_for($schema, {%{$widget}, primaryDevice => $primary});
        like(FHEMCMS_ValidateConfig($config, $schema), qr/Ungueltige Hauptbox/,
            "schema $schema rejects an invalid primary device");
    }
}

my $legacy = config_for(4, {%{$widget}});
like(FHEMCMS_ValidateConfig($legacy, 4), qr/Unbekannter Widget-Typ/,
    'legacy schemas reject the FCUI-only network map');

done_testing();