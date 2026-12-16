use strict;
use warnings;

use JSON::PP ();
use Test::More;

require './FHEM/01_FHEMCMS.pm';

my $json = JSON::PP->new->canonical;
my $media = 'media/' . ('a' x 32) . '.png';
my $grid = {col => 1, row => 2, w => 4, h => 2};
my $config = {
    schemaVersion => 6,
    settings => {layoutMode => 'grid', gridColumns => 48},
    navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 48, h => 1}},
    pages => [
        {id => 'raster', title => 'Raster', widgets => [{id => 'r1', type => 'text', markdown => 'Grid', grid => $grid}]},
        {id => 'floor', title => 'Grundriss', layoutMode => 'freeform', background => $media,
            canvas => {width => 1280, height => 800, scaling => 'fit', snapGrid => 5, mobileBehavior => 'stack'},
            widgets => [
                {id => 'f1', type => 'text', markdown => 'Freeform', grid => $grid,
                    rect => {x => 0, y => 0, w => 1280, h => 800, z => 9999}},
                {id => 'f2', type => 'text', markdown => 'Overlay', hideOnMobile => JSON::PP::true,
                    rect => {x => 1270, y => 790, w => 10, h => 10}},
            ]},
    ],
};
my $bytes = $json->encode($config);
my $groupOnGrid = $json->decode($bytes);
$groupOnGrid->{pages}[0]{widgets}[0]{groupId} = 'group';
like(FHEMCMS_ValidateConfig($groupOnGrid, 6), qr/Widget-Gruppe/, 'grouping rejected on a grid widget');
for my $schema (5, 6) {
    my $graph = $json->decode($bytes);
    pop(@{$graph->{pages}});
    $graph->{schemaVersion} = $schema;
    $graph->{pages}[0]{widgets}[0] = {
        id => 'graph', type => 'fhem-graph', grid => $grid,
        chartType => 'stack', aggregation => 'average', range => '24h', granularity => 'auto',
        series => [
            {device => 'Solar1', reading => 'power', source => 'auto', label => 'Dach', color => '#123abc'},
            {device => 'Solar2', reading => 'power', source => 'filelog', label => '', color => '#ef9900'},
        ],
    };
    is(FHEMCMS_ValidateConfig($graph, $schema), undef, "schema $schema accepts graph with multiple devices");
    for my $value (JSON::PP::true, JSON::PP::false, 1, 'true', undef, {}) {
        my $labels = $json->decode($json->encode($graph));
        $labels->{pages}[0]{widgets}[0]{showPieLabels} = $value;
        if (JSON::PP::is_bool($value)) {
            is(FHEMCMS_ValidateConfig($labels, $schema), undef, "schema $schema accepts boolean pie labels");
        } else {
            like(FHEMCMS_ValidateConfig($labels, $schema), qr/showPieLabels/, "schema $schema rejects non-boolean pie labels");
        }
        for my $value (JSON::PP::true, JSON::PP::false, 1, 'true', undef, {}) {
            my $linear = $json->decode($json->encode($graph));
            $linear->{pages}[0]{widgets}[0]{stackLinear} = $value;
            if (JSON::PP::is_bool($value)) {
                is(FHEMCMS_ValidateConfig($linear, $schema), undef, "schema $schema accepts boolean linear stack");
            } else {
                like(FHEMCMS_ValidateConfig($linear, $schema), qr/stackLinear/, "schema $schema rejects non-boolean linear stack");
            }
        }
    }
    my $advanced = $json->decode($json->encode($graph));
    my $advancedWidget = $advanced->{pages}[0]{widgets}[0];
    @{$advancedWidget}{qw(range granularity axisLabelX axisLabelLeft axisLabelRight showGrid)} =
        ('1700000000_1700100000', '1mo', 'Zeit', 'Watt', 'Grad', JSON::PP::false);
    @{$advancedWidget->{series}[0]}{qw(axis lineStyle lineWidth fill format)} =
        ('right', 'dashed', 4, JSON::PP::true, 'round(2)');
    is(FHEMCMS_ValidateConfig($advanced, $schema), undef, 'custom range and graph styles accepted');
    for my $unit ('W', "\x{b0}C", 'x' x 16) {
        my $withUnit = $json->decode($json->encode($advanced));
        $withUnit->{pages}[0]{widgets}[0]{series}[0]{unit} = $unit;
        is(FHEMCMS_ValidateConfig($withUnit, $schema), undef, "schema $schema accepts optional reading unit");
    }
    for my $unit ('', 'x' x 17, "bad\nunit", undef, {}) {
        my $withUnit = $json->decode($json->encode($advanced));
        $withUnit->{pages}[0]{widgets}[0]{series}[0]{unit} = $unit;
        like(FHEMCMS_ValidateConfig($withUnit, $schema), qr/Graph-Einheit/, "schema $schema rejects invalid reading unit");
    }
    for my $field (['axis', 'middle'], ['lineStyle', 'zigzag'], ['lineWidth', 11], ['fill', 1],
        ['format', 'round(7)'], ['format', 'round(2);system'], ['format', undef]) {
        my $bad = $json->decode($json->encode($advanced));
        $bad->{pages}[0]{widgets}[0]{series}[0]{$field->[0]} = $field->[1];
        like(FHEMCMS_ValidateConfig($bad, $schema), qr/Ungueltig/, "invalid graph style $field->[0] rejected");
    }
    for my $field (
        ['chartType', 'unknown'], ['aggregation', 'sum'], ['range', '1y'], ['granularity', '2h'],
    ) {
        my $bad = $json->decode($json->encode($graph));
        $bad->{pages}[0]{widgets}[0]{$field->[0]} = $field->[1];
        like(FHEMCMS_ValidateConfig($bad, $schema), qr/Ungueltiger/, "invalid graph $field->[0] rejected");
    }
    for my $aggregation ('min', 'max') {
        my $pie = $json->decode($json->encode($graph));
        $pie->{pages}[0]{widgets}[0]{aggregation} = $aggregation;
        is(FHEMCMS_ValidateConfig($pie, $schema), undef, "schema $schema accepts $aggregation aggregation");
    }
    for my $field (['device', 'bad device'], ['reading', '../bad'], ['source', 'sql'],
        ['color', 'red'], ['label', "bad\nlabel"]) {
        my $bad = $json->decode($json->encode($graph));
        $bad->{pages}[0]{widgets}[0]{series}[0]{$field->[0]} = $field->[1];
        like(FHEMCMS_ValidateConfig($bad, $schema), qr/Ungueltig/, "invalid series $field->[0] rejected");
    }
    my $bad = $json->decode($json->encode($graph));
    $bad->{pages}[0]{widgets}[0]{series} = [];
    like(FHEMCMS_ValidateConfig($bad, $schema), qr/Datenreihen/, 'empty graph series rejected');
    $bad->{pages}[0]{widgets}[0]{series} = [($graph->{pages}[0]{widgets}[0]{series}[0]) x 21];
    like(FHEMCMS_ValidateConfig($bad, $schema), qr/Datenreihen/, 'graph series count limited');
}
for my $schema (5, 6) {
    my $kiosk = $json->decode($bytes);
    if ($schema == 5) {
        pop(@{$kiosk->{pages}});
        $kiosk->{schemaVersion} = 5;
    }
    for my $value (JSON::PP::true, JSON::PP::false) {
        $kiosk->{pages}[0]{kiosk} = $value;
        is(FHEMCMS_ValidateConfig($kiosk, $schema), undef, "schema $schema accepts boolean kiosk setting");
    }
    for my $value (1, 'true', undef, {}) {
        $kiosk->{pages}[0]{kiosk} = $value;
        like(FHEMCMS_ValidateConfig($kiosk, $schema), qr/Kioskmodus/, "schema $schema rejects non-boolean kiosk");
    }
}
is(FHEMCMS_ValidateConfig($config, 6), undef, 'mixed pages, allowed overlap and exact canvas-edge placement');
is($json->encode($config), $bytes, 'validation does not rewrite defaults or remembered grid positions');
for my $schema (5, 6, 7) {
    my $candidate = $json->decode($bytes);
    pop(@{$candidate->{pages}});
    $candidate->{schemaVersion} = $schema;
    for my $style (qw(classic tabs underline cards)) {
        $candidate->{navigation}{style} = $style;
        my $before = $json->encode($candidate);
        is(FHEMCMS_ValidateConfig($candidate, $schema), undef, "schema $schema accepts $style navigation");
        is($json->encode($candidate), $before, 'navigation style is preserved during validation');
    }
    for my $invalid (undef, '', 'other', 'tabs ', [], {}, JSON::PP::true) {
        $candidate->{navigation}{style} = $invalid;
        like(FHEMCMS_ValidateConfig($candidate, $schema), qr/Navigationsstil/, "schema $schema rejects invalid navigation style");
    }
    delete $candidate->{navigation}{style};
    for my $display (qw(text icon both)) {
        $candidate->{navigation}{items} = [{page => $candidate->{pages}[0]{id}, icon => 'light_light', display => $display}];
        is(FHEMCMS_ValidateConfig($candidate, $schema), undef, "schema $schema accepts navigation icon $display");
    }
    for my $item ({icon => '../invalid', display => 'both'}, {display => 'icon'},
        {icon => 'light_light', display => 'other'}, {icon => ''}, {icon => {}, display => 'both'}) {
        $candidate->{navigation}{items} = [{page => $candidate->{pages}[0]{id}, %{$item}}];
        like(FHEMCMS_ValidateConfig($candidate, $schema), qr/Navigations(?:icon|anzeige)/,
            "schema $schema rejects invalid navigation icon settings");
    }
}
for my $enabled (JSON::PP::true, JSON::PP::false) {
    my $candidate = $json->decode($bytes);
    $candidate->{pages}[1]{widgets}[0]{forceCard} = $enabled;
    is(FHEMCMS_ValidateConfig($candidate, 6), undef, 'Freeform accepts real forceCard booleans');
}
for my $value (undef, 0, 1, 'true', [], {}) {
    my $candidate = $json->decode($bytes);
    $candidate->{pages}[1]{widgets}[0]{forceCard} = $value;
    like(FHEMCMS_ValidateConfig($candidate, 6), qr/forceCard/, 'forceCard rejects non-boolean values');
}
for my $schema (5, 6) {
    my $candidate = $json->decode($bytes);
    pop(@{$candidate->{pages}});
    $candidate->{schemaVersion} = $schema;
    $candidate->{pages}[0]{widgets}[0]{forceCard} = JSON::PP::false;
    like(FHEMCMS_ValidateConfig($candidate, $schema), qr/forceCard/, 'Grid rejects forceCard even when false');
}
for my $enabled (JSON::PP::true, JSON::PP::false) {
    for my $dim (0, 0.125, 0.5, 1e-7) {
        my $candidate = $json->decode($bytes);
        $candidate->{pages}[1]{renderAsPins} = $enabled;
        $candidate->{pages}[1]{backgroundDim} = $dim;
        my $before = $json->encode($candidate);
        is(FHEMCMS_ValidateConfig($candidate, 6), undef, 'optional Pin page fields are accepted');
        is($json->encode($candidate), $before, 'Pin validation leaves all data unchanged');
    }
}
for my $field ('renderAsPins', 'backgroundDim') {
    my @invalid = $field eq 'renderAsPins' ? (undef, 0, 1, 'true', [], {})
        : (undef, '0.5', -0.01, 0.501, JSON::PP::true, JSON::PP::false, [], {});
    for my $value (@invalid) {
        my $candidate = $json->decode($bytes);
        $candidate->{pages}[1]{$field} = $value;
        like(FHEMCMS_ValidateConfig($candidate, 6), qr/\Q$field\E/, "$field rejects invalid JSON type or bounds");
    }
    for my $schema (5, 6) {
        my $candidate = $json->decode($bytes);
        pop(@{$candidate->{pages}});
        $candidate->{schemaVersion} = $schema;
        $candidate->{pages}[0]{$field} = $field eq 'renderAsPins' ? JSON::PP::false : 0;
        like(FHEMCMS_ValidateConfig($candidate, $schema), qr/\Q$field\E/, 'Grid pages reject Pin fields even at defaults');
    }
}
my $legacy = $json->decode($bytes);
pop(@{$legacy->{pages}});
$legacy->{schemaVersion} = 5;
is(FHEMCMS_ValidateConfig($legacy, 5), undef, 'schema 5 grid without layoutMode remains valid');
$legacy->{settings}{pageCanvas} = {width => 820, height => 1180, mobileBehavior => 'stack'};
$legacy->{settings}{pageNavigationRect} = {x => 20, y => 10, w => 780, h => 60};
is(FHEMCMS_ValidateConfig($legacy, 5), undef, 'grid-only CMS can store common dimensions and navigation');
$legacy->{settings}{pageNavigationRect}{w} = 820;
like(FHEMCMS_ValidateConfig($legacy, 5), qr/Geometrie der Navigation/, 'shared navigation must fit the common canvas');
$legacy->{settings}{pageNavigationRect}{w} = 780;
like(FHEMCMS_ValidateConfig($config, 5), qr/schemaVersion/, 'schema 5 validation refuses schema 6');
$legacy->{pages}[0]{layoutMode} = 'grid';
like(FHEMCMS_ValidateConfig($legacy, 5), qr/layoutMode/, 'schema 5 rejects schema 6 fields');

my $defaults = $json->decode($bytes);
$defaults->{pages}[1]{canvas}{snapGrid} = 20;
is(FHEMCMS_ValidateConfig($defaults, 6), undef, '20 pixel snap grid is accepted in schema 6');
$defaults->{settings}{pageCanvas} = {width => 1280, height => 800, snapGrid => 20};
is(FHEMCMS_ValidateConfig($defaults, 6), undef, '20 pixel snap grid is accepted for shared canvas');
delete $defaults->{settings}{pageCanvas};
delete @{$defaults->{pages}[1]{canvas}}{qw(scaling snapGrid mobileBehavior)};
$defaults->{pages}[0]{layoutMode} = 'grid';
is(FHEMCMS_ValidateConfig($defaults, 6), undef, 'optional canvas settings and explicit grid are accepted');
$defaults->{pages}[1]{navigationRect} = {x => 1, y => 2, w => 400, h => 48};
is(FHEMCMS_ValidateConfig($defaults, 6), undef, 'page-specific navigation rectangle is accepted');
$defaults->{pages}[1]{navigationRect}{w} = 1280;
like(FHEMCMS_ValidateConfig($defaults, 6), qr/Geometrie der Navigation/, 'navigation rectangle cannot exceed canvas');
delete $defaults->{pages}[1]{navigationRect};
$defaults->{pages}[0]{navigationRect} = {x => 1, y => 2, w => 400, h => 48};
like(FHEMCMS_ValidateConfig($defaults, 6), qr/nur auf Freeform-Seiten/, 'Grid page cannot store a Freeform navigation rectangle');

for my $case (
    ['unknown layout', sub { $_[0]{layoutMode} = 'other' }, qr/Layoutmodus/],
    ['missing canvas', sub { delete $_[0]{canvas} }, qr/canvas/],
    ['canvas below minimum', sub { $_[0]{canvas}{width} = 199 }, qr/canvas\.width/],
    ['canvas above maximum', sub { $_[0]{canvas}{height} = 7681 }, qr/canvas\.height/],
    ['JSON string is not a pixel number', sub { $_[0]{canvas}{width} = '1280' }, qr/canvas\.width/],
    ['invalid scaling', sub { $_[0]{canvas}{scaling} = 'stretch' }, qr/canvas\.scaling/],
    ['invalid snap grid', sub { $_[0]{canvas}{snapGrid} = 2 }, qr/canvas\.snapGrid/],
    ['phase-2 mobile mode', sub { $_[0]{canvas}{mobileBehavior} = 'custom' }, qr/canvas\.mobileBehavior/],
    ['missing rect', sub { delete $_[1]{rect} }, qr/rect/],
    ['negative x', sub { $_[1]{rect}{x} = -1 }, qr/Koordinaten/],
    ['fractional y', sub { $_[1]{rect}{y} = 0.5 }, qr/Koordinaten/],
    ['undersized width', sub { $_[1]{rect}{w} = 9 }, qr/Koordinaten/],
    ['horizontal overflow', sub { $_[1]{rect}{x} = 1 }, qr/Koordinaten/],
    ['vertical overflow', sub { $_[1]{rect}{y} = 1 }, qr/Koordinaten/],
    ['out-of-range layer', sub { $_[1]{rect}{z} = 10000 }, qr/rect\.z/],
    ['numeric boolean', sub { $_[1]{hideOnMobile} = 1 }, qr/hideOnMobile/],
    ['invalid group string', sub { $_[1]{groupId} = 'bad group' }, qr/Widget-Gruppe/],
    ['numeric group ID', sub { $_[1]{groupId} = 1 }, qr/Widget-Gruppe/],
    ['phase-2 mobile rectangle', sub { $_[1]{mobileRect} = {} }, qr/mobileRect/],
    ['invalid remembered grid position', sub { $_[1]{grid}{col} = 0 }, qr/Rasterwerte/],
    ['invalid existing asset format', sub { $_[0]{background} = 'unknown.png' }, qr/Hintergrundbild/],
    ['widget configuration still validated', sub { delete $_[1]{markdown} }, qr/markdown/],
) {
    my ($name, $modify, $error) = @{$case};
    my $candidate = $json->decode($bytes);
    my $page = $candidate->{pages}[1];
    $modify->($page, $page->{widgets}[0]);
    like(FHEMCMS_ValidateConfig($candidate, 6), $error, $name);
}

my $mixed = $json->decode($bytes);
my $shared = $json->decode($bytes);
$shared->{settings}{sharedFreeformSize} = JSON::PP::true;
like(FHEMCMS_ValidateConfig($shared, 6), qr/Freeform-Startseite/, 'sharing requires a Freeform start page');
my $second_freeform = $json->decode($bytes)->{pages}[1];
$second_freeform->{id} = 'another';
unshift @{$shared->{pages}}, $second_freeform;
is(FHEMCMS_ValidateConfig($shared, 6), undef, 'Freeform pages share dimensions without affecting Grid pages');
$second_freeform->{canvas}{width}++;
like(FHEMCMS_ValidateConfig($shared, 6), qr/Startseite entsprechen/, 'mismatched inherited dimensions are rejected');
$mixed->{pages}[0]{widgets}[0]{rect} = {x => 0, y => 0, w => 10, h => 10};
like(FHEMCMS_ValidateConfig($mixed, 6), qr/rect/, 'grid page rejects Freeform widget geometry');
delete $mixed->{pages}[0]{widgets}[0]{rect};
$mixed->{pages}[0]{widgets}[0]{grid}{row} = 1;
like(FHEMCMS_ValidateConfig($mixed, 6), qr/Schema-6-Raster/, 'grid page keeps navigation collision validation');

done_testing();
