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
my $mediaDir = File::Spec->catdir($root, 'www', 'fhem-cms', 'CMS', 'media');
make_path($mediaDir);
$attr{global}{modpath} = $root;
my ($error, $dataDir, $created) = FHEMCMS_CreateDataDir('CMS');
is($error, undef, 'creates CMS data directory');
is(FHEMCMS_EnsureConfig('CMS', $dataDir, $created), undef, 'creates initial live configuration');

my $json = JSON::PP->new->utf8->canonical;
my ($initial, $initialError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($initialError, undef, 'reads initial state');
my $livePath = File::Spec->catfile($dataDir, 'config.json');
my ($liveBytes) = FHEMCMS_ReadFile($livePath);
my $wizardDraft = $json->decode($json->encode($initial->{live}));
$wizardDraft->{pages}[0]{title} = 'Wizard';
is(FHEMCMS_LayoutDraftCommand($dataDir, 0, 'wizard-save', $initial->{token},
    encode_base64($json->encode($wizardDraft), '')), undef, 'wizard save uses its atomic rollback transaction');
my ($saved, $savedError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($savedError, undef, 'reads wizard-saved state');
ok($saved->{wizardRollback}, 'state exposes a valid wizard rollback');
is($saved->{live}{pages}[0]{title}, $initial->{live}{pages}[0]{title}, 'wizard save leaves live configuration untouched');
is(FHEMCMS_LayoutDraftCommand($dataDir, 0, 'wizard-undo', $saved->{token}), undef,
    'wizard undo is accepted by the versioned command');
my ($undone, $undoError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($undoError, undef, 'reads state after undo');
is($undone->{draft}, undef, 'undo restores absence of the previous draft');
ok(!$undone->{wizardRollback}, 'undo clears the rollback marker');
my ($liveAfterUndo) = FHEMCMS_ReadFile($livePath);
is($liveAfterUndo, $liveBytes, 'undo preserves live bytes exactly');

my $oldDraft = $json->decode($json->encode($initial->{live}));
$oldDraft->{pages}[0]{title} = 'Vorheriger Entwurf';
is(FHEMCMS_WriteVersion5Draft($dataDir, $oldDraft, $undone->{token}, 1), undef,
    'creates an existing draft before another wizard save');
my ($beforeSecond, $beforeSecondError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($beforeSecondError, undef, 'reads state before second wizard save');
my ($oldDraftBytes) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'draft.json'));
my $secondWizard = $json->decode($json->encode($beforeSecond->{draft}));
$secondWizard->{pages}[0]{title} = 'Wizard ersetzt Entwurf';
is(FHEMCMS_WriteVersion5Draft($dataDir, $secondWizard, $beforeSecond->{token}, 1, 1), undef,
    'wizard save replaces the draft through the rollback journal');
my ($secondSaved, $secondError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($secondError, undef, 'reads second wizard save');
ok($secondSaved->{wizardRollback}, 'second wizard save exposes undo');
is(FHEMCMS_UndoWizardDraft($dataDir, $secondSaved->{token}), undef, 'undo restores the prior draft');
my ($restoredDraftBytes) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'draft.json'));
is($restoredDraftBytes, $oldDraftBytes, 'undo restores prior draft bytes exactly');

my ($beforeCrash, $beforeCrashError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($beforeCrashError, undef, 'reads state before interrupted wizard transaction');
my $generation = tempdir('wizard-rollback-XXXXXXXX', DIR => $dataDir, CLEANUP => 0);
my $generationName = File::Basename::basename($generation);
my $crashPending = {
    action => 'save', generation => $generationName, beforeToken => $beforeCrash->{token},
    afterToken => FHEMCMS_WizardTokenFromBytes($liveBytes, 'interrupted draft', 1), draftPresent => 1,
};
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'wizard-rollback.pending.json'),
    $json->encode($crashPending)), undef, 'writes simulated pre-commit journal');
my ($recovered, $recoveryError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($recoveryError, undef, 'recovery resolves a save interrupted before draft replacement');
is($recovered->{token}, $beforeCrash->{token}, 'pre-commit recovery preserves the original state');
ok(!-e File::Spec->catfile($dataDir, 'wizard-rollback.pending.json'), 'recovery clears completed journal');
ok(!-e $generation, 'recovery removes uncommitted snapshot');

my ($previousDraftBytes) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'draft.json'));
my $interruptedCandidate = $json->decode($json->encode($recovered->{draft}));
$interruptedCandidate->{pages}[0]{title} = 'Absturz nach Draft-Rename';
my $interruptedBytes = JSON::PP->new->utf8->canonical->pretty->encode($interruptedCandidate);
my $committedGeneration = tempdir('wizard-rollback-XXXXXXXX', DIR => $dataDir, CLEANUP => 0);
my $committedGenerationName = File::Basename::basename($committedGeneration);
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($committedGeneration, 'draft.json'), $previousDraftBytes),
    undef, 'stores the prior draft before the simulated save crash');
my $committedPending = {
    action => 'save', generation => $committedGenerationName,
    beforeToken => $recovered->{token},
    afterToken => FHEMCMS_WizardTokenFromBytes($liveBytes, $interruptedBytes, 1), draftPresent => 1,
};
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'wizard-rollback.pending.json'),
    $json->encode($committedPending)), undef, 'writes journal before simulated draft replacement');
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'draft.json'), $interruptedBytes),
    undef, 'simulates draft replacement before the recovery marker is committed');
my ($committedRecovery, $committedRecoveryError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($committedRecoveryError, undef, 'recovery completes a save interrupted after draft replacement');
is($committedRecovery->{token}, $committedPending->{afterToken}, 'recovery recognizes the committed draft bytes');
ok($committedRecovery->{wizardRollback}, 'recovery activates the matching rollback snapshot');
is(FHEMCMS_UndoWizardDraft($dataDir, $committedRecovery->{token}), undef,
    'recovered wizard save can immediately be undone');
my ($afterCommittedUndoBytes) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'draft.json'));
is($afterCommittedUndoBytes, $previousDraftBytes, 'recovered undo restores exact prior bytes');

my $undoDraft = $json->decode($json->encode($recovered->{draft}));
$undoDraft->{pages}[0]{title} = 'Crash-Abbruch';
is(FHEMCMS_WriteVersion5Draft($dataDir, $undoDraft, $recovered->{token}, 1, 1), undef,
    'creates a transaction for interrupted undo recovery');
my ($pendingUndoState) = FHEMCMS_ReadVersion5State($dataDir, 1);
my ($rollback) = FHEMCMS_ReadWizardRollback($dataDir, $pendingUndoState->{token});
my $previousToken = FHEMCMS_WizardTokenFromBytes(
    $liveBytes, $rollback->{bytes}, $rollback->{manifest}{draftPresent});
my $undoPending = {
    action => 'undo', generation => $rollback->{manifest}{generation},
    beforeToken => $pendingUndoState->{token}, afterToken => $previousToken,
    draftPresent => $rollback->{manifest}{draftPresent},
};
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'wizard-rollback.pending.json'),
    $json->encode($undoPending)), undef, 'writes simulated undo journal');
my $snapshotPath = File::Spec->catfile($dataDir, $rollback->{manifest}{generation});
my $restoredBytes = $rollback->{bytes};
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'draft.json'), $restoredBytes), undef,
    'simulates undo draft replacement');
unlink(File::Spec->catfile($dataDir, 'wizard-rollback.json')) or die $!;
my ($recoveredUndo, $recoveredUndoError) = FHEMCMS_ReadVersion5State($dataDir, 1);
is($recoveredUndoError, undef, 'recovery completes undo if marker was removed before interruption');
is_deeply($recoveredUndo->{draft}, $recovered->{draft}, 'interrupted undo restores the exact earlier configuration');
ok(!$recoveredUndo->{wizardRollback}, 'completed undo remains unavailable after recovery');
ok(!-e $snapshotPath, 'completed undo removes its snapshot');

my ($beforeAssetSave) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $assetId = 'c' x 32;
my $assetFile = "$assetId.png";
my $assetDraft = $json->decode($json->encode($beforeAssetSave->{live}));
push(@{$assetDraft->{pages}[0]{widgets}}, {
    id => 'old-image', type => 'text', html => "<img src=\"media/$assetFile\">",
    grid => {col => 1, row => 2, w => 4, h => 2},
});
is(FHEMCMS_WriteVersion5Draft($dataDir, $assetDraft, $beforeAssetSave->{token}, 1), undef,
    'creates a prior draft that references a media asset');
my ($beforeAssetWizard) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $assetWizardDraft = $json->decode($json->encode($beforeAssetWizard->{live}));
$assetWizardDraft->{pages}[0]{title} = 'Wizard ohne bisheriges Bild';
is(FHEMCMS_WriteVersion5Draft($dataDir, $assetWizardDraft, $beforeAssetWizard->{token}, 1, 1), undef,
    'wizard save replaces the asset-referencing draft');
my $assetUsage = FHEMCMS_AssetUsage('CMS', {id => $assetId, image => 1, file => $assetFile});
ok(grep({ $_->{source} eq 'Wizard-Rücknahme' } @{$assetUsage}),
    'asset usage includes references retained by the active wizard rollback');

my ($beforeConflict) = FHEMCMS_ReadVersion5State($dataDir, 1);
my $conflictGeneration = tempdir('wizard-rollback-XXXXXXXX', DIR => $dataDir, CLEANUP => 0);
my $conflictName = File::Basename::basename($conflictGeneration);
my $conflictingPending = {
    action => 'save', generation => $conflictName, beforeToken => $beforeConflict->{token},
    afterToken => 'f' x 64, draftPresent => 1,
};
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'wizard-rollback.pending.json'),
    $json->encode($conflictingPending)), undef, 'writes a journal with a conflicting external state');
my $externalDraftConfig = $json->decode($json->encode($beforeConflict->{draft}));
$externalDraftConfig->{pages}[0]{title} = 'Externe Aenderung';
my $externalDraft = JSON::PP->new->utf8->canonical->pretty->encode($externalDraftConfig);
is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'draft.json'), $externalDraft), undef,
    'simulates an unrelated external draft update');
my (undef, $conflictError) = FHEMCMS_ReadVersion5State($dataDir, 1);
like($conflictError, qr/weicht vom gespeicherten Zustand/,
    'recovery rejects conflicting state instead of overwriting it');
my ($externalBytes) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'draft.json'));
is($externalBytes, $externalDraft, 'conflict recovery leaves external draft bytes untouched');
unlink(File::Spec->catfile($dataDir, 'wizard-rollback.pending.json')) or die $!;
is(FHEMCMS_WizardRemoveGeneration($dataDir, $conflictName), undef, 'removes the simulated conflict snapshot');

is(FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'wizard-rollback.pending.json'), '{'),
    undef, 'writes malformed journal fixture');
my (undef, $malformedError) = FHEMCMS_ReadVersion5State($dataDir, 1);
like($malformedError, qr/Ungueltiges wizard-rollback\.pending\.json/,
    'malformed journal is returned as an explicit state error');
unlink(File::Spec->catfile($dataDir, 'wizard-rollback.pending.json')) or die $!;

done_testing();
