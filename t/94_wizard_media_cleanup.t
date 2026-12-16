use strict;
use warnings;

use File::Path qw(make_path);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::PP ();
use MIME::Base64 qw(encode_base64);
use Test::More;

our %attr;
sub Log3 { return; }
require './FHEM/01_FHEMCMS.pm';

my $root = tempdir(CLEANUP => 1);
my $pageDir = File::Spec->catdir($root, 'www', 'fhem-cms', 'CMS');
make_path(File::Spec->catdir($pageDir, 'media'));
$attr{global}{modpath} = $root;
my ($error, $dataDir, $created) = FHEMCMS_CreateDataDir('CMS');
is($error, undef, 'creates the CMS data directory');
is(FHEMCMS_EnsureConfig('CMS', $dataDir, $created), undef, 'creates the initial live config');

my $hash = {NAME => 'CMS'};
my $json = JSON::PP->new->utf8->canonical;
my $sequence = 0;
my ($layoutBytes, $layoutError) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'config.json'));
is($layoutError, undef, 'reads the initial live config');
my $layout = $json->decode($layoutBytes);
is($layout->{schemaVersion}, 5, 'starts with the supported schema 5 format');
my $upload = sub {
    my ($marker) = @_;
    my $token = sprintf('%032x', ++$sequence);
    my $png = "\x89PNG\r\n\x1a\n" . ($marker x 32);
    my $path = FHEMCMS_Set($hash, 'CMS', 'magicmedia', encode_base64($png, ''), $token);
    like($path, qr{\Amedia/[0-9a-f]{32}\.png\z}, 'Magic media upload returns a local path');
    return ($path, $token);
};
my $mediaPath = sub {
    return File::Spec->catfile($pageDir, split(m{/}, $_[0]));
};
my $cleanup = sub {
    return FHEMCMS_Set($hash, 'CMS', 'magicmediacleanup', $_[0], $_[1]);
};
my $release = sub {
    return FHEMCMS_Set($hash, 'CMS', 'magicmediarelease', $_[0], $_[1]);
};

my ($orphan, $orphanToken) = $upload->('a');
ok(-f $mediaPath->($orphan), 'new Magic background is stored');
is($cleanup->($orphan, $orphanToken), undef, 'unused Wizard upload is cleaned up');
ok(!-e $mediaPath->($orphan), 'unused background file is removed');
is($cleanup->($orphan, $orphanToken), undef, 'cleanup is idempotent');

my ($savedImage, $savedToken) = $upload->('g');
is($release->($savedImage, $savedToken), undef, 'successful Wizard save releases its lease');
ok(-f $mediaPath->($savedImage), 'releasing a successful upload lease keeps the image');
is($cleanup->($savedImage, $savedToken), undef, 'released lease cannot authorize cleanup');
ok(-f $mediaPath->($savedImage), 'later cleanup cannot remove an image after lease release');

my ($shared, $firstLease) = $upload->('f');
my $secondLease = sprintf('%032x', ++$sequence);
is(FHEMCMS_Set($hash, 'CMS', 'magicmedia',
    encode_base64("\x89PNG\r\n\x1a\n" . ('f' x 32), ''), $secondLease), $shared,
    'concurrent Wizard upload reuses the pending Magic background');
is($cleanup->($shared, $firstLease), undef, 'first cleanup releases only its own lease');
ok(-f $mediaPath->($shared), 'active Wizard lease protects the shared image');
is($cleanup->($shared, $secondLease), undef, 'last unused Wizard lease removes the image');
ok(!-e $mediaPath->($shared), 'image is removed after every Wizard releases its lease');

my $ordinary = FHEMCMS_Set($hash, 'CMS', 'media',
    encode_base64("\x89PNG\r\n\x1a\n" . ('b' x 32), ''));
like($ordinary, qr{\Amedia/[0-9a-f]{32}\.png\z}, 'ordinary media upload succeeds');
is($cleanup->($ordinary, 'f' x 32), undef, 'cleanup ignores files not registered by Magic');
ok(-f $mediaPath->($ordinary), 'ordinary media remains untouched');

my $existingToken = sprintf('%032x', ++$sequence);
is(FHEMCMS_Set($hash, 'CMS', 'magicmedia',
    encode_base64("\x89PNG\r\n\x1a\n" . ('b' x 32), ''), $existingToken), $ordinary,
    'Magic re-upload reuses a file originally created by ordinary media upload');
is($cleanup->($ordinary, $existingToken), undef, 'an existing file receives no cleanup permission');
ok(-f $mediaPath->($ordinary), 'existing background is not deleted');

my ($liveImage, $liveToken) = $upload->('c');
my ($liveState) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $live = $json->decode($json->encode($liveState->{live}));
$live->{pages}[0]{background} = $liveImage;
is(FHEMCMS_WriteVersion5Draft($dataDir, $live, $liveState->{token}, 1), undef,
    'stores a draft reference to the uploaded live image');
my ($beforePublish) = FHEMCMS_ReadVersion5State($dataDir, 1);
my (undef, $publishError) = FHEMCMS_PublishVersion5Draft($dataDir, $beforePublish->{token}, 1);
is($publishError, undef, 'publishes the live image reference');
is($cleanup->($liveImage, $liveToken), undef, 'cleanup succeeds without deleting a live reference');
ok(-f $mediaPath->($liveImage), 'live background remains available');

my ($draftImage, $draftToken) = $upload->('d');
my ($draftState) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $draft = $json->decode($json->encode($draftState->{live}));
$draft->{pages}[0]{background} = $draftImage;
is(FHEMCMS_WriteVersion5Draft($dataDir, $draft, $draftState->{token}, 1), undef,
    'stores a draft reference to the uploaded image');
is($cleanup->($draftImage, $draftToken), undef, 'cleanup succeeds without deleting a draft reference');
ok(-f $mediaPath->($draftImage), 'draft background remains available');

my ($rollbackImage, $rollbackToken) = $upload->('e');
my ($beforeRollback) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $previousDraft = $json->decode($json->encode($beforeRollback->{draft}));
$previousDraft->{pages}[0]{background} = $rollbackImage;
is(FHEMCMS_WriteVersion5Draft($dataDir, $previousDraft, $beforeRollback->{token}, 1), undef,
    'stores the image in the draft before Wizard save');
my ($wizardBefore) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $wizardDraft = $json->decode($json->encode($wizardBefore->{draft}));
delete($wizardDraft->{pages}[0]{background});
$wizardDraft->{pages}[0]{title} = 'Wizard-Entwurf';
is(FHEMCMS_LayoutDraftCommand($dataDir, 1, 'wizard-save', $wizardBefore->{token},
    encode_base64($json->encode($wizardDraft), '')), undef,
    'Wizard save creates a rollback snapshot without the previous background');
is($cleanup->($rollbackImage, $rollbackToken), undef, 'cleanup recognizes a background referenced by rollback');
ok(-f $mediaPath->($rollbackImage), 'rollback background remains available');

like($cleanup->('../outside.png', 'a' x 32), qr/Ungueltiger Medienpfad/,
    'cleanup rejects paths outside the media directory');
ok(-f $mediaPath->($ordinary), 'invalid paths do not alter unrelated files');

done_testing();
