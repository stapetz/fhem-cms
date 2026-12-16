use strict;
use warnings;

use File::Path qw(make_path);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::PP ();
use Test::More;

our %attr;
sub Log3 { return; }
require './FHEM/01_FHEMCMS.pm';

my $root = tempdir(CLEANUP => 1);
make_path(File::Spec->catdir($root, 'www', 'fhem-cms', 'CMS'));
$attr{global}{modpath} = $root;
my ($error, $dataDir, $created) = FHEMCMS_CreateDataDir('CMS');
is($error, undef, 'creates the CMS data directory');
is(FHEMCMS_EnsureConfig('CMS', $dataDir, $created), undef, 'creates the initial live config');
my $path = File::Spec->catfile($dataDir, 'config.json');
my ($original, $readError) = FHEMCMS_ReadFile($path);
is($readError, undef, 'reads initial config bytes');
is(JSON::PP->new->decode($original)->{schemaVersion}, 5, 'fresh devices use schema 5');

my $hash = {NAME => 'CMS'};
like(FHEMCMS_Set($hash, 'CMS', 'layoutupgrade'), qr/Unknown argument layoutupgrade/,
    'legacy layout conversion command is unavailable');
is(FHEMCMS_Get($hash, 'CMS', 'layoutformat') =~ /"schemaVersion":5/ ? 1 : 0, 1,
    'layout format remains readable after the removed command');
my ($after, $afterError) = FHEMCMS_ReadFile($path);
is($afterError, undef, 'reads config after rejected command');
is($after, $original, 'rejected command leaves live data byte-identical');

done_testing();
