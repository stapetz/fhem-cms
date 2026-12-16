use strict;
use warnings;

use File::Path qw(make_path);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::PP ();
use Test::More;

our %attr;
sub CommandAttr { return undef; }
sub Log3 { return; }
require './FHEM/01_FHEMCMS.pm';

my $root = tempdir(CLEANUP => 1);
make_path(File::Spec->catdir($root, 'www', 'fhem-cms'));
$attr{global}{modpath} = $root;
my $json = JSON::PP->new->utf8->canonical;
sub read_bytes {
    my ($path) = @_;
    my ($bytes, $error) = FHEMCMS_ReadFile($path);
    die $error if defined($error);
    return $bytes;
}
my $name = 'CMS';
my $hash = {NAME => $name};
is(FHEMCMS_Define($hash, "$name FHEMCMS"), undef, 'defines a new CMS');
my $dir = File::Spec->catdir($root, 'fhem-cms-data', $name);
my $livePath = File::Spec->catfile($dir, 'config.json');
my ($original, $originalError) = FHEMCMS_ReadFile($livePath);
is($originalError, undef, 'reads initial live bytes');
my $live = $json->decode($original);
is($live->{schemaVersion}, 5, 'new devices start in schema 5');

subtest 'schema 4 conversion endpoints are unavailable and leave data unchanged' => sub {
    like(FHEMCMS_Get($hash, $name, 'migrationstate'), qr/Unknown argument migrationstate/,
        'migration source endpoint is removed');
    like(FHEMCMS_Get($hash, $name, 'migrationpreview', 'e30='), qr/Unknown argument migrationpreview/,
        'migration preview endpoint is removed');
    like(FHEMCMS_Set($hash, $name, 'layoutupgrade'), qr/Unknown argument layoutupgrade/,
        'layout upgrade command is removed');
    like(FHEMCMS_Set($hash, $name, 'migrationcommit', 'migrate', 'a' x 64, 'e30='),
        qr/Unknown argument migrationcommit/, 'old migration transaction endpoint is removed');
    is(read_bytes($livePath), $original, 'rejected conversion attempts preserve live bytes');
};

subtest 'verified schema 5 restore keeps exact backup and rollback bytes' => sub {
    my $backup = JSON::PP->new->decode($original);
    $backup->{pages}[0]{title} = 'Wiederhergestellt';
    my $backupBytes = JSON::PP->new->utf8->canonical->pretty->encode($backup);
    my $backupName = 'config.json.20000101-000000.bak';
    my $backupPath = File::Spec->catfile($dir, $backupName);
    open(my $out, '>:raw', $backupPath) or die "Cannot create backup: $!";
    print {$out} $backupBytes or die "Cannot write backup: $!";
    close($out) or die "Cannot close backup: $!";

    my (undef, $token, $previewError) = FHEMCMS_PreviewBackupRestore($dir, $backupName);
    is($previewError, undef, 'previews a valid schema 5 backup');
    is(read_bytes($livePath), $original, 'preview does not modify live bytes');
    my ($rollbackName, $restoreError) = FHEMCMS_CommitBackupRestore($dir, $backupName, $token);
    is($restoreError, undef, 'commits the verified restore');
    is(read_bytes($livePath), $backupBytes, 'restores exact backup bytes');
    is(read_bytes(File::Spec->catfile($dir, $rollbackName)), $original,
        'creates a byte-exact rollback backup');

    my (undef, $redoToken, $redoPreviewError) = FHEMCMS_PreviewBackupRestore($dir, $rollbackName);
    is($redoPreviewError, undef, 'previews the rollback backup');
    my (undef, $staleError) = FHEMCMS_CommitBackupRestore($dir, $backupName, $redoToken);
    like($staleError, qr/veraltet/, 'rejects a token bound to another backup');
    my (undef, $redoError) = FHEMCMS_CommitBackupRestore($dir, $rollbackName, $redoToken);
    is($redoError, undef, 'restores the rollback backup');
    is(read_bytes($livePath), $original, 'restores the original live bytes');
};

done_testing();
