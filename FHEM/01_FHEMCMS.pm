package main;

use strict;
use warnings;
use Cwd qw(abs_path);
use Digest::MD5 qw(md5_hex);
use Digest::SHA qw(sha256_hex);
use Fcntl qw(O_CREAT O_EXCL O_WRONLY);
use File::Copy qw(copy);
use File::Path qw(make_path remove_tree);
use File::Spec;
use File::Basename ();
use File::Temp qw(tempdir tempfile);
use IO::Handle ();
use JSON::PP ();
use MIME::Base64 qw(decode_base64 encode_base64);
use POSIX qw(strftime);
use Time::HiRes ();
use Time::Local ();
use lib File::Spec->catdir(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib');
use FHEMCMS::NetworkHttpProbe;

require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'Assets.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'Admin.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'Weather.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'LogIndex.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'LogIndexJobs.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'NetworkScan.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'FritzMesh.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'NetworkOui.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'ServiceIcons.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'FTUI.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'FUIPImport.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'WidgetTree.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'SatStream.pm');
require File::Spec->catfile(File::Basename::dirname(File::Spec->rel2abs(__FILE__)), 'lib', 'FHEMCMS', 'SatScanJobs.pm');

our $FHEMCMS_VERSION = '1.57.4-dev';
our ($readingFnAttributes, $FW_ME);
our (%attr, %data);
our $FHEMCMS_MAX_CONFIG_BYTES = 1048576;
our $FHEMCMS_MAX_BACKUPS = 20;
our $FHEMCMS_MAX_TEXT = 20000;
our $FHEMCMS_REFRESH_INTERVAL = 10;
our %FHEMCMS_LAST_REFRESH;
our %FHEMCMS_PURGED;
our $FHEMCMS_USAGE_BACKUPS = 20;
our $FHEMCMS_MAX_HTML = 50000;
our $FHEMCMS_MAX_FREE_HTML = 50000;
our $FHEMCMS_MAX_MEDIA_BYTES = 3145728;
our $FHEMCMS_MAX_MEDIA_FILES = 200;
our %FHEMCMS_MAGIC_MEDIA_CLEANUP;
our $FHEMCMS_MAGIC_MEDIA_CLEANUP_TTL = 600;
our $FHEMCMS_MAGIC_MEDIA_CLEANUP_MAX = 64;
our $FHEMCMS_MAGIC_MEDIA_CLEANUP_LEASE_MAX = 128;
our $FHEMCMS_MAX_ICONS = 5000;
my $FHEMCMS_ICON_NAME = qr{\A(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./-]{0,79}\z};
my $FHEMCMS_MEDIA_NAME = qr/\A[0-9a-f]{32}\.(?:png|jpg|gif|webp)\z/;

sub FHEMCMS_Initialize {
    my ($modHash) = @_;

    $modHash->{DefFn} = 'FHEMCMS_Define';
    $modHash->{UndefFn} = 'FHEMCMS_Undef';
    $modHash->{GetFn} = 'FHEMCMS_Get';
    $modHash->{SetFn} = 'FHEMCMS_Set';
    $modHash->{AttrFn} = 'FHEMCMS_Attr';
    $modHash->{FW_summaryFn} = 'FHEMCMS_Summary';
    $modHash->{AttrList} = 'adminMenu:0,1 allowExternalLookups:0,1 dbLog fileLog historySource:auto,dblog,filelog ' . ($readingFnAttributes // '');
    $data{FWEXT}{'/fhemcms-assets'}{FUNC} = 'FHEMCMS_AssetDownload';
    $data{FWEXT}{'/fhemcms-images'}{FUNC} = 'FHEMCMS_AssetImage';
    $data{FWEXT}{'/fhemcms-admin'}{FUNC} = 'FHEMCMS_AdminEndpoint';
    $data{FWEXT}{'/fhemcms-sat-stream'}{FUNC} = 'FHEMCMS_SatStreamEndpoint';
    $data{FWEXT}{'/fhemcms-sat-enigma-channels'}{FUNC} = 'FHEMCMS_SatEnigmaChannelsEndpoint';
    $data{FWEXT}{'/fhemcms-sat-discover'}{FUNC} = 'FHEMCMS_SatDiscoveryEndpoint';
    $data{FWEXT}{'/fhemcms-sat-scan'}{FUNC} = 'FHEMCMS_SatScanEndpoint';
}

sub FHEMCMS_Attr {
    my ($command, $name, $attribute, $value) = @_;
    return 'adminMenu erwartet 0 oder 1'
        if ($command eq 'set' && $attribute eq 'adminMenu'
            && (!defined($value) || $value !~ /\A[01]\z/));
    return 'allowExternalLookups erwartet 0 oder 1'
        if ($command eq 'set' && $attribute eq 'allowExternalLookups'
            && (!defined($value) || $value !~ /\A[01]\z/));
    return undef;
}

sub FHEMCMS_Define {
    my ($hash, $def) = @_;
    my @args = split(/\s+/, $def // '');
    my $name = $hash->{NAME} // '';

    return 'Usage: define <name> FHEMCMS'
        if (@args != 2 || $args[0] ne $name || uc($args[1]) ne 'FHEMCMS');
    return 'Der Device-Name darf nur Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich enthalten'
        if ($name !~ /\A[A-Za-z0-9_.-]{1,128}\z/ || $name eq '.' || $name eq '..');

    $hash->{VERSION} = $FHEMCMS_VERSION;

    my $modPath = $main::attr{global}{modpath};
    my $hadPage = defined($modPath) && $modPath ne ''
        && -e File::Spec->catfile($modPath, 'www', 'fhem-cms', $name, 'index.html');
    delete($FHEMCMS_PURGED{$name});
    my $error = FHEMCMS_CreateStartPage($name);
    return $error if (defined($error));

    if ($hadPage) {
        my ($existingError) = FHEMCMS_CreateDataDir($name, 1);
        return "Bestehendes CMS: $existingError; Sicherung pruefen" if (defined($existingError));
    }

    my ($dataError, $dataDir, $created) = FHEMCMS_CreateDataDir($name);
    return $dataError if (defined($dataError));
    $error = FHEMCMS_EnsureConfig($name, $dataDir, $created);
    return $error if (defined($error));

    if (!defined($main::attr{$name}{room}) || $main::attr{$name}{room} eq '') {
        $error = CommandAttr(undef, "$name room FHEM CMS");
        return $error if (defined($error));
    }

    $hash->{STATE} = 'defined';
    FHEMCMS_LogIndexSchedule();
    return undef;
}

sub FHEMCMS_Undef {
    my ($hash) = @_;
    FHEMCMS_NetworkScanCancel($hash);
    FHEMCMS_NetworkOuiCancel($hash);
    FHEMCMS_ServiceIconCancel($hash);
    my $satDiscovery = delete($main::FHEMCMS_SAT_DISCOVERY_JOBS{$hash->{NAME} // ''});
    BlockingKill($satDiscovery->{worker}) if ($satDiscovery && $satDiscovery->{worker});
    my $satScan = $main::FHEMCMS_SAT_SCAN_JOBS{$hash->{NAME} // ''};
    if ($satScan && ($satScan->{status} // '') eq 'running') {
        my $error = FHEMCMS_SatScanCancel($hash->{NAME});
        Log3($hash->{NAME}, 2, "FHEMCMS: $error") if (defined($error));
    }
    for my $id (keys %main::FHEMCMS_SAT_STREAMS) {
        FHEMCMS_SatStreamClose($id) if (($main::FHEMCMS_SAT_STREAMS{$id}{cms} // '') eq ($hash->{NAME} // ''));
    }
    if (defined(&RemoveInternalTimer) && !grep {
        $_ ne ($hash->{NAME} // '') && ref($main::defs{$_}) eq 'HASH'
            && ($main::defs{$_}{TYPE} // '') eq 'FHEMCMS'
    } keys %main::defs) {
        RemoveInternalTimer($main::FHEMCMS_LOG_INDEX_TIMER, 'FHEMCMS_LogIndexTimer');
    }
    for my $id (keys %main::FHEMCMS_ASSET_UPLOADS) {
        next if ($main::FHEMCMS_ASSET_UPLOADS{$id}{name} ne $hash->{NAME});
        RemoveInternalTimer($id, 'FHEMCMS_AssetUploadExpired');
        FHEMCMS_AssetUploadExpired($id);
    }
    return undef;
}

sub FHEMCMS_ValidName {
    my ($name) = @_;
    return defined($name) && $name =~ /\A[A-Za-z0-9_.-]{1,128}\z/ && $name !~ /\A\.{1,2}\z/;
}

sub FHEMCMS_Get {
    my ($hash, $name, $cmd, @args) = @_;
    $cmd //= '';

    return 'Die Daten dieses Devices wurden geloescht; bitte das Device loeschen oder FHEM neu starten'
        if (defined($name) && $FHEMCMS_PURGED{$name});

    if ($cmd eq 'logreadings') {
        return 'logreadings erwartet <device> [auto|dblog|filelog]' if (@args < 1 || @args > 2);
        return FHEMCMS_LogReadings($name, @args);
    }
    if ($cmd eq 'logdevices') {
        return 'logdevices erwartet [auto|dblog|filelog]' if (@args > 1);
        return FHEMCMS_LogReadings($name, 'all', $args[0] // 'auto', 1);
    }
    if ($cmd eq 'systemlogs') {
        return 'systemlogs erwartet keine Parameter' if (@args);
        return FHEMCMS_SystemLogs($name);
    }
    if ($cmd eq 'ftuisources') {
        return 'ftuisources erwartet optional ein Verzeichnis unter www oder device <name>'
            if (@args > 2 || (@args == 2 && $args[0] ne 'device'));
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return FHEMCMS_FtuiSources(@args);
    }
    if ($cmd eq 'ftuidevices') {
        return 'ftuidevices erwartet keine Parameter' if (@args);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return FHEMCMS_FtuiDevices();
    }
    if ($cmd eq 'fuipmigration') {
        return 'fuipmigration erwartet ein FUIP-Device' if (@args != 1);
        return FHEMCMS_FuipMigration($args[0]);
    }

    if ($cmd eq 'history') {
        return 'history erwartet <device> <reading> [Zeitraum] [auto|raw|15m|1h|1d|1w|1mo|1y] [auto|dblog|filelog]'
            if (@args < 2 || @args > 5);
        return FHEMCMS_History($name, @args);
    }

    if ($cmd eq 'weather' || $cmd eq 'weathergeocode' || $cmd eq 'weatherdevices'
        || $cmd eq 'weatherstations' || $cmd eq 'weathertemperature') {
        return FHEMCMS_WeatherGet($hash, $cmd, @args);
    }

    if ($cmd eq 'url') {
        return 'Ungueltiges Device'
            if (!defined($name) || $name ne ($hash->{NAME} // '') || !FHEMCMS_ValidName($name));
        my $basePath = $main::FW_ME || '/fhem';
        $basePath =~ s{/$}{};
        return $basePath . '/fhem-cms/' . $name . '/index.html';
    }

    if ($cmd eq 'networkmap') {
        return 'networkmap erwartet keine Parameter' if (@args);
        return FHEMCMS_NetworkMapGet($name);
    }
    if ($cmd eq 'fritzmeshsnapshot') {
        return FHEMCMS_FritzMeshGet($hash, @args);
    }
    if ($cmd eq 'serviceicons') {
        return 'serviceicons erwartet keine Parameter' if (@args);
        return FHEMCMS_ServiceIconsGet($name);
    }

    if ($cmd eq 'layoutformat') {
        return 'layoutformat erwartet keine Parameter' if (@args);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        my ($format, $formatError) = FHEMCMS_ReadLayoutFormat($dataDir);
        return $formatError if (defined($formatError));
        return JSON::PP->new->utf8->canonical->encode({
            schemaVersion => $format,
            ($format >= 5 ? (freeform => JSON::PP::true) : ()),
            widgetTree => JSON::PP::true,
            adminMenuEnabled => ($main::attr{$name}{adminMenu} // '0') eq '1'
                ? JSON::PP::true : JSON::PP::false,
        });
    }

    if ($cmd eq 'version5state' || $cmd eq 'version6state') {
        return "$cmd erwartet keine Parameter" if (@args);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        my ($state, $stateError) = FHEMCMS_ReadVersion5State($dataDir, $cmd eq 'version6state');
        return $stateError if (defined($stateError));
        return JSON::PP->new->utf8->canonical->encode($state);
    }

    if ($cmd eq 'version5blueprints') {
        return 'version5blueprints erwartet keine Parameter' if (@args);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        my ($blueprints, $token, $readError) = FHEMCMS_ReadBlueprints($dataDir);
        return $readError if (defined($readError));
        return JSON::PP->new->utf8->canonical->encode({items => $blueprints, token => $token});
    }

    if ($cmd eq 'restorebackups') {
        return 'restorebackups erwartet keine Parameter' if (@args);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        my $listError;
        my @backups = FHEMCMS_ListBackups($dataDir, \$listError);
        return $listError if (defined($listError));
        return JSON::PP->new->utf8->canonical->encode(\@backups);
    }

    if ($cmd eq 'restorereview') {
        return 'restorereview erwartet genau einen Backup-Namen' if (@args != 1);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        my ($backupBytes, $token, $previewError, $liveBytes) =
            FHEMCMS_PreviewBackupRestore($dataDir, $args[0]);
        return $previewError if (defined($previewError));
        my $json = JSON::PP->new->utf8->canonical;
        return $json->encode({
            live => $json->decode($liveBytes), backup => $json->decode($backupBytes), token => $token,
        });
    }

    if ($cmd eq 'config' || $cmd eq 'backups' || $cmd eq 'draft' || $cmd eq 'status') {
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name);
        return $error if (defined($error));

        if ($cmd eq 'backups') {
            return JSON::PP->new->utf8->canonical->encode([FHEMCMS_ListBackups($dataDir)]);
        }
        return FHEMCMS_UpgradePending($dataDir) if (FHEMCMS_UpgradePending($dataDir));
        my $draftFile = File::Spec->catfile($dataDir, 'draft.json');
        if ($cmd eq 'status') {
            return JSON::PP->new->utf8->canonical->encode({draft => (-f $draftFile ? JSON::PP::true : JSON::PP::false)});
        }
        if ($cmd eq 'draft' && -f $draftFile) {
            my ($format, $formatError) = FHEMCMS_ReadLayoutFormat($dataDir);
            return "Live-Konfiguration kann nicht geprueft werden: $formatError" if (defined($formatError));
            return 'Live-Konfiguration hat eine nicht unterstuetzte schemaVersion; alter Entwurfszugriff abgelehnt'
                if ($format != 4);
        }
        # Ohne Entwurf startet die Bearbeitung mit einer Kopie des Live-Stands.
        my $source = ($cmd eq 'draft' && -f $draftFile) ? $draftFile : File::Spec->catfile($dataDir, 'config.json');
        my ($text, $readError) = FHEMCMS_ReadFile($source);
        return $readError if (defined($readError));
        my ($config, $parseError) = FHEMCMS_ParseConfig($text);
        return "Konfiguration ist ungueltig: $parseError" if (defined($parseError));
        return JSON::PP->new->utf8->canonical->encode($config);
    }

    if ($cmd eq 'assets') {
        return 'assets erwartet keine Parameter' if (@args);
        return FHEMCMS_AssetsDispatch($name, {op => 'list'});
    }

    if ($cmd eq 'media') {
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $mediaDir) = FHEMCMS_MediaDir($name);
        return $error if (defined($error));
        return JSON::PP->new->utf8->encode([FHEMCMS_ListMedia($mediaDir)]);
    }

    if ($cmd eq 'icons') {
        return JSON::PP->new->utf8->encode([FHEMCMS_ListIcons()]);
    }

    return 'Unknown argument ' . $cmd . ', choose one of url:noArg networkmap:noArg fritzmeshsnapshot serviceicons:noArg config:noArg draft:noArg status:noArg backups:noArg media:noArg assets:noArg icons:noArg logreadings logdevices systemlogs:noArg ftuisources ftuidevices:noArg fuipmigration history weather weathergeocode weatherdevices:noArg weatherstations weathertemperature layoutformat:noArg restorebackups:noArg restorereview version5state:noArg version6state:noArg version5blueprints:noArg';
}

# Abgelehnte Schreibbefehle werden mit Befehl und Fehlertext protokolliert, nie mit den uebergebenen Inhalten.
sub FHEMCMS_Set {
    my ($hash, $name, $cmd, @args) = @_;
    my $result = FHEMCMS_SetCommand($hash, $name, $cmd, @args);
    if (defined($result) && length($result) && defined($cmd)
        && $cmd =~ /\A(?:config|draft|restore|restorecommit|publish|discard|media|magicmedia|magicmediacleanup|magicmediarelease|purge|rebuild|scanNetwork|updateNetworkDevice|probeNetworkServices|updateOuiDb|cacheServiceIcons|version[56]draft|version5blueprints)\z/
        && !($cmd eq 'version5blueprints' && $result =~ /\A\{"token":"[0-9a-f]{64}"\}\z/)) {
        my $reason = substr($result, 0, 200);
        $reason =~ s/[\x00-\x1f\x7f]/ /g;
        Log3($name, 3, "FHEMCMS ($name): set $cmd abgewiesen: $reason");
    }
    return $result;
}

sub FHEMCMS_SetCommand {
    my ($hash, $name, $cmd, @args) = @_;
    $cmd //= '';

    if ($cmd eq 'scanNetwork') {
        return 'scanNetwork erwartet live|draft und eine Widget-ID' if (@args != 2);
        return FHEMCMS_NetworkScanStart($hash, $name, @args);
    }

    if ($cmd eq 'updateNetworkDevice') {
        return 'updateNetworkDevice erwartet einen kodierten Datensatz' if (@args != 1);
        return FHEMCMS_NetworkMapUpdate($name, $args[0]);
    }

    if ($cmd eq 'probeNetworkServices') {
        return 'probeNetworkServices erwartet einen kodierten Datensatz' if (@args != 1);
        return FHEMCMS_NetworkProbeStart($hash, $name, $args[0]);
    }

    if ($cmd eq 'updateOuiDb') {
        return 'updateOuiDb erwartet keine Parameter' if (@args);
        return FHEMCMS_NetworkOuiUpdateStart($hash, $name);
    }

    if ($cmd eq 'cacheServiceIcons') {
        return 'cacheServiceIcons erwartet eine kommagetrennte Liste von Icon-Kennungen' if (@args != 1);
        return FHEMCMS_ServiceIconsFetch($name, $args[0]);
    }

    if ($cmd eq 'purge') {
        return 'purge erwartet den Device-Namen als Bestaetigung' if (@args != 1);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return 'Zur Bestaetigung muss der Device-Name angegeben werden' if ($args[0] ne $name);
        my $error = FHEMCMS_Purge($name);
        return $error if (defined($error));
        $FHEMCMS_PURGED{$name} = 1;
        $hash->{STATE} = 'purged' if (ref($hash) eq 'HASH');
        Log3($name, 2, "FHEMCMS ($name): Daten und Startseite wurden geloescht");
        return undef;
    }

    return 'Die Daten dieses Devices wurden geloescht; bitte das Device loeschen oder FHEM neu starten'
        if (defined($name) && $FHEMCMS_PURGED{$name});

    if ($cmd eq 'version5blueprints') {
        return 'version5blueprints erwartet Zustandskennung und Base64-Daten' if (@args != 2);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return 'Ungueltige Zustandskennung' if (!defined($args[0]) || $args[0] !~ /\A[0-9a-f]{64}\z/);
        return 'Vorlagen sind zu gross' if (!defined($args[1]) || length($args[1]) > 2 * $FHEMCMS_MAX_CONFIG_BYTES);
        return 'Vorlagen sind nicht Base64-kodiert' if ($args[1] !~ /\A[A-Za-z0-9+\/]+={0,2}\z/);
        my $decoded = decode_base64($args[1]);
        return 'Vorlagen sind zu gross' if (length($decoded) > $FHEMCMS_MAX_CONFIG_BYTES);
        my $blueprints = eval { JSON::PP->new->utf8->decode($decoded) };
        return 'Vorlagen sind kein gueltiges JSON' if ($@ || !defined($blueprints));
        my $validationError = FHEMCMS_ValidateBlueprints($blueprints);
        return $validationError if (defined($validationError));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        my (undef, $currentToken, $readError) = FHEMCMS_ReadBlueprints($dataDir);
        return $readError if (defined($readError));
        return 'Vorlagen wurden zwischenzeitlich geändert; bitte erneut laden' if ($currentToken ne $args[0]);
        my $path = File::Spec->catfile($dataDir, 'blueprints.json');
        my $bytes = JSON::PP->new->utf8->canonical->pretty->encode($blueprints);
        my $writeError = FHEMCMS_WriteUpgradeFile($path, $bytes, 1);
        return $writeError if (defined($writeError));
        return JSON::PP->new->utf8->canonical->encode({token => sha256_hex($bytes)});
    }

    if ($cmd eq 'restorecommit') {
        return 'restorecommit erwartet Zustandskennung und Backup-Namen' if (@args != 2);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        my ($backup, $restoreError) = FHEMCMS_RestoreCommand($dataDir, @args);
        return $restoreError if (defined($restoreError));
        return JSON::PP->new->utf8->canonical->encode({backup => $backup});
    }

    if ($cmd eq 'version5draft' || $cmd eq 'version6draft') {
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name, 1);
        return $error if (defined($error));
        return FHEMCMS_Version5DraftCommand($dataDir, @args) if ($cmd eq 'version5draft');
        return FHEMCMS_LayoutDraftCommand($dataDir, 1, @args) if ($cmd eq 'version6draft');
        return FHEMCMS_LayoutDraftCommand($dataDir, 1, @args);
    }

    if ($cmd eq 'assets') {
        return 'assets erwartet genau eine kodierte Anfrage' if (@args != 1);
        return FHEMCMS_AssetsDispatch($name, $args[0]);
    }

    if ($cmd eq 'media') {
        return 'media erwartet genau einen Base64-Parameter' if (@args != 1);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $file) = FHEMCMS_StoreMedia($name, $args[0]);
        return $error if (defined($error));
        return "media/$file";
    }

    if ($cmd eq 'magicmedia') {
        return 'magicmedia erwartet Base64-Daten und Bereinigungskennung' if (@args != 2);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return 'Ungueltige Bereinigungskennung'
            if (!defined($args[1]) || ref($args[1]) || $args[1] !~ /\A[0-9a-f]{32}\z/);
        my $capacityError = FHEMCMS_MagicMediaCleanupCapacity($args[1]);
        return $capacityError if (defined($capacityError));
        my ($error, $file, $created, $digest) = FHEMCMS_StoreMedia($name, $args[0]);
        return $error if (defined($error));
        my $registerError = FHEMCMS_RegisterMagicMediaCleanup($name, $file, $created, $digest, $args[1]);
        return $registerError if (defined($registerError));
        return "media/$file";
    }

    if ($cmd eq 'magicmediacleanup') {
        return 'magicmediacleanup erwartet Medienpfad und Bereinigungskennung' if (@args != 2);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return FHEMCMS_CleanupMagicMedia($name, $args[0], $args[1]);
    }

    if ($cmd eq 'magicmediarelease') {
        return 'magicmediarelease erwartet Medienpfad und Bereinigungskennung' if (@args != 2);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return FHEMCMS_ReleaseMagicMedia($name, $args[0], $args[1]);
    }

    if ($cmd eq 'publish' || $cmd eq 'discard') {
        return "$cmd erwartet keine Parameter" if (@args);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name);
        return $error if (defined($error));
        $error = FHEMCMS_LegacyWriteGuard($name, $dataDir, $cmd);
        return $error if (defined($error));
        my $draftFile = File::Spec->catfile($dataDir, 'draft.json');
        if ($cmd eq 'discard') {
            return undef if (!-e $draftFile);
            return "Entwurf konnte nicht geloescht werden: $!" if (!unlink($draftFile));
            return undef;
        }
        return 'Es gibt keinen Entwurf zum Veroeffentlichen' if (!-f $draftFile);
        my ($text, $readError) = FHEMCMS_ReadFile($draftFile);
        return $readError if (defined($readError));
        my ($config, $parseError) = FHEMCMS_ParseConfig($text);
        return "Entwurf ist ungueltig: $parseError" if (defined($parseError));
        my $writeError = FHEMCMS_WriteConfig($name, $dataDir, $config);
        return $writeError if (defined($writeError));
        # Der Live-Stand ist gesichert und geschrieben; ein verbleibender Entwurf waere nur ein Duplikat.
        unlink($draftFile);
        Log3($name, 3, "FHEMCMS ($name): Entwurf wurde veroeffentlicht");
        return undef;
    }

    if ($cmd eq 'config' || $cmd eq 'restore' || $cmd eq 'draft') {
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        return "$cmd erwartet genau einen Parameter" if (@args != 1);
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name);
        return $error if (defined($error));
        $error = FHEMCMS_LegacyWriteGuard($name, $dataDir, $cmd);
        return $error if (defined($error));

        if ($cmd eq 'restore') {
            return FHEMCMS_RestoreBackup($name, $dataDir, $args[0]);
        }

        # Base64, damit Leerzeichen und Semikolons den FHEM-Befehl nicht veraendern.
        return 'Konfiguration ist zu gross' if (length($args[0]) > 2 * $FHEMCMS_MAX_CONFIG_BYTES);
        return 'Konfiguration ist nicht Base64-kodiert' if ($args[0] !~ /\A[A-Za-z0-9+\/]+={0,2}\z/);
        my ($config, $parseError) = FHEMCMS_ParseConfig(decode_base64($args[0]));
        return $parseError if (defined($parseError));
        return FHEMCMS_WriteConfig($name, $dataDir, $config, $cmd eq 'draft' ? 'draft.json' : 'config.json');
    }

    if ($cmd eq 'rebuild') {
        return 'rebuild erwartet keine Parameter' if (@args);
        return 'Ungueltiges Device' if (!FHEMCMS_ValidName($name));
        my $error = FHEMCMS_CreateStartPage($name);
        return $error if (defined($error));
        $FHEMCMS_LAST_REFRESH{$name} = time();
        return undef;
    }

    return 'Unknown argument ' . $cmd . ', choose one of ' . FHEMCMS_SetUsage($name);
}

# Die neuesten Backups erscheinen als Auswahlliste bei "restore".
sub FHEMCMS_SetUsage {
    my ($name) = @_;
    my @backups;
    if (FHEMCMS_ValidName($name) && !$FHEMCMS_PURGED{$name}) {
        my ($error, $dataDir) = FHEMCMS_CreateDataDir($name);
        @backups = FHEMCMS_ListBackups($dataDir) if (!defined($error));
        splice(@backups, $FHEMCMS_USAGE_BACKUPS) if (@backups > $FHEMCMS_USAGE_BACKUPS);
    }
    my $restore = @backups ? 'restore:' . join(',', @backups) : 'restore';
    return "config draft publish:noArg discard:noArg $restore rebuild:noArg media purge scanNetwork:live,draft updateNetworkDevice probeNetworkServices updateOuiDb:noArg cacheServiceIcons version5blueprints";
}

sub FHEMCMS_Summary {
    my ($webName, $name) = @_;
    return '' if (!defined($name) || $name !~ /\A[A-Za-z0-9_.-]{1,128}\z/);
    return 'Daten geloescht - Device kann geloescht werden' if ($FHEMCMS_PURGED{$name});

    # Nach einem Update zeigt der Startlink sofort auf eine Seite mit neuem Cache-Token.
    my $now = time();
    if (!defined($FHEMCMS_LAST_REFRESH{$name}) || $now - $FHEMCMS_LAST_REFRESH{$name} >= $FHEMCMS_REFRESH_INTERVAL) {
        $FHEMCMS_LAST_REFRESH{$name} = $now;
        my $error = FHEMCMS_CreateStartPage($name);
        Log3($name, 2, "FHEMCMS ($name): Startseite konnte nicht aktualisiert werden: $error")
            if (defined($error));
    }

    my $basePath = $main::FW_ME || '/fhem';
    $basePath =~ s{/$}{};
    my $entry = $basePath . '/fhem-cms/' . $name . '/index.html';
    my ($assetToken) = FHEMCMS_AssetInfo(File::Spec->catdir($main::attr{global}{modpath}, 'www', 'fhem-cms'));
    return '<a href="' . $entry . '?mode=edit&amp;cms-assets=' . $assetToken
        . '" target="_blank" rel="noopener">CMS starten</a> <a href="' . $entry
        . '?cms-assets=' . $assetToken . '" target="_blank" rel="noopener">Zeige Homepage</a>';
}

# Entfernt Datenordner und Startseite eines Devices. Symlinks und fremde Dateien werden nicht angetastet.
sub FHEMCMS_Purge {
    my ($name, $checkOnly) = @_;
    return 'Ungueltiger CMS-Device-Name' if (!FHEMCMS_ValidName($name));
    my $modPath = $main::attr{global}{modpath};
    return 'FHEM global modpath ist nicht gesetzt' if (!defined($modPath) || $modPath eq '');
    my $root = abs_path($modPath);
    return 'FHEM global modpath verweist nicht auf ein Verzeichnis' if (!defined($root) || !-d $root);

    my $dataRoot = abs_path(File::Spec->catdir($root, 'fhem-cms-data'));
    my $cmsRoot = abs_path(File::Spec->catdir($root, 'www', 'fhem-cms'));
    my $dataDir = File::Spec->catdir($root, 'fhem-cms-data', $name);
    my $pageDir = File::Spec->catdir($root, 'www', 'fhem-cms', $name);
    my $marker = '<!-- generated by 01_FHEMCMS.pm; do not edit -->';

    for my $entry ([$dataDir, $dataRoot], [$pageDir, $cmsRoot]) {
        my ($dir, $parent) = @{$entry};
        next if (!-e $dir && !-l $dir);
        return "Verzeichnis '$dir' ist ein Symlink und wird nicht geloescht" if (-l $dir);
        my $real = abs_path($dir);
        return "Verzeichnis '$dir' liegt ausserhalb des erwarteten Bereichs"
            if (!defined($parent) || !defined($real) || !FHEMCMS_IsChildPath($real, $parent));
    }

    # Die Startseite nur loeschen, wenn sie vom Modul stammt und sonst nichts im Ordner liegt.
    if (-d $pageDir) {
        opendir(my $dh, $pageDir) or return "Verzeichnis '$pageDir' konnte nicht gelesen werden: $!";
        my @entries = grep { $_ ne '.' && $_ ne '..' } readdir($dh);
        closedir($dh);
        my $mediaDir = File::Spec->catdir($pageDir, 'media');
        my @foreign = grep { $_ ne 'index.html' && $_ !~ /\Aindex\.html\..*\.tmp\z/ && $_ ne 'media' } @entries;
        if (grep { $_ eq 'media' } @entries) {
            return "Verzeichnis '$mediaDir' ist kein reines Medienverzeichnis" if (-l $mediaDir || !-d $mediaDir);
            opendir(my $mh, $mediaDir) or return "Verzeichnis '$mediaDir' konnte nicht gelesen werden: $!";
            my @mediaForeign = grep { $_ ne '.' && $_ ne '..' && $_ !~ $FHEMCMS_MEDIA_NAME
                && $_ !~ /\A\.upload-.*\.tmp\z/ } readdir($mh);
            closedir($mh);
            return "Medienverzeichnis enthaelt fremde Dateien (" . join(', ', sort @mediaForeign) . ')'
                if (@mediaForeign);
        }
        return "Verzeichnis '$pageDir' enthaelt fremde Dateien (" . join(', ', sort @foreign) . ')' if (@foreign);
        if (grep { $_ eq 'index.html' } @entries) {
            my ($text, $readError) = FHEMCMS_ReadFile(File::Spec->catfile($pageDir, 'index.html'));
            return $readError if (defined($readError));
            return 'Die Startseite stammt nicht von diesem Modul und wird nicht geloescht'
                if (index($text, $marker) < 0);
        }
    }

    return undef if ($checkOnly);
    for my $dir ($dataDir, $pageDir) {
        next if (!-d $dir);
        my $errors;
        remove_tree($dir, {error => \$errors});
        return FHEMCMS_PathError('Verzeichnis konnte nicht geloescht werden', $dir, $errors)
            if (ref($errors) eq 'ARRAY' && @{$errors});
    }
    return undef;
}

sub FHEMCMS_CreateStartPage {
    my ($name) = @_;
    my $modPath = $main::attr{global}{modpath};
    return 'FHEM global modpath ist nicht gesetzt'
        if (!defined($modPath) || $modPath eq '');

    my $root = abs_path($modPath);
    return 'FHEM global modpath verweist nicht auf ein Verzeichnis'
        if (!defined($root) || !-d $root);

    my $wwwPath = File::Spec->catdir($root, 'www');
    my $wwwRoot = abs_path($wwwPath);
    return 'Das FHEM-Verzeichnis www wurde nicht gefunden'
        if (!defined($wwwRoot) || !-d $wwwRoot);

    my $cmsPath = File::Spec->catdir($wwwRoot, 'fhem-cms');
    if (!-d $cmsPath) {
        my $errors;
        make_path($cmsPath, {error => \$errors});
        return FHEMCMS_PathError('CMS-Verzeichnis konnte nicht angelegt werden', $cmsPath, $errors)
            if (ref($errors) eq 'ARRAY' && @{$errors});
    }

    my $cmsRoot = abs_path($cmsPath);
    return 'Das CMS-Verzeichnis liegt nicht innerhalb des FHEM-www-Verzeichnisses'
        if (!defined($cmsRoot) || !FHEMCMS_IsChildPath($cmsRoot, $wwwRoot));

    my $devicePath = File::Spec->catdir($cmsRoot, $name);
    if (!-d $devicePath) {
        my $errors;
        make_path($devicePath, {error => \$errors});
        return FHEMCMS_PathError('Device-Verzeichnis konnte nicht angelegt werden', $devicePath, $errors)
            if (ref($errors) eq 'ARRAY' && @{$errors});
    }
    my $realPath = abs_path($devicePath);
    return 'Das CMS-Device-Verzeichnis liegt ausserhalb des CMS-Verzeichnisses'
        if (!defined($realPath) || !FHEMCMS_IsChildPath($realPath, $cmsRoot));

    my $filePath = File::Spec->catfile($devicePath, 'index.html');
    my $marker = '<!-- generated by 01_FHEMCMS.pm; do not edit -->';
    my $managed = 0;
    if (-e $filePath) {
        if (open(my $existing, '<', $filePath)) {
            my $firstLine = <$existing>;
            close($existing);
            $managed = defined($firstLine) && index($firstLine, $marker) >= 0;
        }
        return 'Die CMS-Startseite existiert bereits und wird nicht überschrieben'
            if (!$managed);
    }

    my ($token, @modules) = FHEMCMS_AssetInfo($cmsRoot);
    my $importMap = JSON::PP->new->canonical->pretty->encode({
        imports => {map { ("../$_" => "../$_?v=$token") } @modules},
    });
    $importMap =~ s/\n\z//;

    my $htmlName = FHEMCMS_HtmlEscape($name);
    my $content = <<"HTML";
$marker
<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="fhem-cms-device" content="$htmlName">
  <meta name="fhem-cms-assets" content="$token">
  <meta name="fhem-cms-version" content="$FHEMCMS_VERSION">
  <title>fhem-cms - $htmlName</title>
  <link rel="stylesheet" href="../css/fhem-cms.css?v=$token">
  <link rel="stylesheet" href="../css/fcui-gridstack.css?v=$token">
  <script type="importmap">
$importMap
  </script>
  <script type="module">
    try {
      const response = await fetch(location.href, {cache: 'no-store', credentials: 'same-origin'});
      if (!response.ok) throw new Error('Startseite: HTTP ' + response.status);
      const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
      const current = fresh.querySelector('meta[name="fhem-cms-assets"]')?.content;
      if (!/^[a-f0-9]{10}\$/.test(current || '')) throw new Error('Aktueller Frontend-Stand fehlt');
      if (current !== '$token') {
        const url = new URL(location.href);
        url.searchParams.set('cms-assets', current);
        location.replace(url.href);
      } else {
        await import('../js/fhem-cms.js?v=$token');
      }
    } catch (error) {
      const status = document.querySelector('.cms-status');
      status.setAttribute('data-error', '');
      status.textContent = 'Frontend konnte nicht aktualisiert werden: ' + error.message;
    }
  </script>
</head>
<body>
  <main class="cms-shell">
    <p class="cms-status" role="status">Frontend wird geladen ...</p>
  </main>
</body>
</html>
HTML

    if ($managed) {
        my $current;
        if (open(my $in, '<', $filePath)) {
            local $/;
            $current = <$in>;
            close($in);
        }
        return undef if (defined($current) && $current eq $content);
    }

    my $writePath = $managed ? "$filePath.tmp" : $filePath;
    my $output;
    if (!sysopen($output, $writePath, O_WRONLY | O_CREAT | O_EXCL, 0644)) {
        return "CMS-Startseite konnte nicht angelegt werden: $!";
    }
    my $written = print {$output} $content;
    my $closeOk = close($output);
    if (!$written || !$closeOk) {
        my $writeError = "$!";
        unlink($writePath);
        return "CMS-Startseite konnte nicht vollstaendig geschrieben werden: $writeError";
    }
    if ($managed && !rename($writePath, $filePath)) {
        my $renameError = "$!";
        unlink($writePath);
        return "CMS-Startseite konnte nicht aktualisiert werden: $renameError";
    }

    return undef;
}

# Token aus dem Inhalt der Frontend-Dateien, damit Browser nach einem Update neu laden.
sub FHEMCMS_AssetInfo {
    my ($cmsRoot) = @_;
    my $digest = Digest::MD5->new;
    my @modules;
    foreach my $dir ('css', 'js', 'components') {
        my $dirPath = File::Spec->catdir($cmsRoot, $dir);
        next if (!opendir(my $dh, $dirPath));
        my @files = sort grep { /\A[A-Za-z0-9_.-]+\.(?:js|css)\z/ } readdir($dh);
        closedir($dh);
        foreach my $file (@files) {
            my $path = File::Spec->catfile($dirPath, $file);
            next if (!-f $path);
            open(my $in, '<:raw', $path) or next;
            local $/;
            $digest->add("$dir/$file\0", scalar(<$in>) // '');
            close($in);
            push(@modules, "$dir/$file") if ($file =~ /\.js\z/ && $file ne 'fhem-cms.js');
        }
    }
    return (substr($digest->hexdigest, 0, 10), @modules);
}

sub FHEMCMS_CreateDataDir {
    my ($name, $existingOnly) = @_;
    my $modPath = $main::attr{global}{modpath};
    return ('FHEM global modpath ist nicht gesetzt')
        if (!defined($modPath) || $modPath eq '');

    my $root = abs_path($modPath);
    return ('FHEM global modpath verweist nicht auf ein Verzeichnis')
        if (!defined($root) || !-d $root);

    my $dataPath = File::Spec->catdir($root, 'fhem-cms-data');
    my $devicePath = File::Spec->catdir($dataPath, $name);
    my $created = 0;
    if (!-d $devicePath) {
        return ('CMS-Datenverzeichnis existiert nicht') if ($existingOnly);
        my $errors;
        my @createdPaths = make_path($devicePath, {mode => 0750, error => \$errors});
        return (FHEMCMS_PathError('Datenverzeichnis konnte nicht angelegt werden', $devicePath, $errors))
            if (ref($errors) eq 'ARRAY' && @{$errors});
        $created = scalar grep { $_ eq $devicePath } @createdPaths;
    }

    my $dataRoot = abs_path($dataPath);
    my $realPath = abs_path($devicePath);
    return ('Das CMS-Datenverzeichnis liegt ausserhalb des FHEM-Verzeichnisses')
        if (!defined($dataRoot) || !defined($realPath)
            || !FHEMCMS_IsChildPath($dataRoot, $root) || !FHEMCMS_IsChildPath($realPath, $dataRoot));

    return (undef, $realPath, $created);
}

sub FHEMCMS_ReadBlueprints {
    my ($dataDir) = @_;
    my $path = File::Spec->catfile($dataDir, 'blueprints.json');
    return (undef, undef, 'Symlink fuer Vorlagen ist nicht erlaubt') if (-l $path);
    my $bytes = '';
    if (-e $path) {
        my ($read, $error) = FHEMCMS_ReadFile($path);
        return (undef, undef, $error) if (defined($error));
        $bytes = $read;
    }
    my $items = length($bytes)
        ? eval { JSON::PP->new->utf8->decode($bytes) }
        : [];
    return (undef, undef, 'Vorlagendatei enthaelt ungueltiges JSON') if ($@ || !defined($items));
    my $error = FHEMCMS_ValidateBlueprints($items);
    return (undef, undef, $error) if (defined($error));
    return ($items, sha256_hex($bytes), undef);
}

sub FHEMCMS_ValidateBlueprints {
    my ($items) = @_;
    return 'Vorlagen muessen eine Liste sein' if (ref($items) ne 'ARRAY');
    return 'Es koennen hoechstens 100 Vorlagen gespeichert werden' if (@{$items} > 100);
    my %names;
    for my $item (@{$items}) {
        return 'Ungueltige Vorlage' if (ref($item) ne 'HASH'
            || scalar(keys(%{$item})) != 2
            || !exists($item->{name}) || !exists($item->{widget})
            || ref($item->{name}) || !defined($item->{name})
            || $item->{name} !~ /\A[^\x00-\x1f\x7f]{1,64}\z/
            || $item->{name} !~ /\S/
            || ref($item->{widget}) ne 'HASH');
        return 'Vorlagenname ist doppelt vorhanden' if ($names{$item->{name}}++);
        my $widget = eval { JSON::PP->new->decode(JSON::PP->new->encode($item->{widget})) };
        return 'Vorlagen-Widget ist ungueltig' if ($@ || ref($widget) ne 'HASH');
        return 'Vorlagen-Widget benoetigt ein Raster' if (ref($widget->{grid}) ne 'HASH');
        $widget->{grid} = {%{$widget->{grid}}, col => 1, row => 2};
        my $config = {
            schemaVersion => 5,
            theme => 'dark',
            settings => {layoutMode => 'grid', gridColumns => 12},
            navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
            pages => [{id => 'blueprints', title => 'Vorlagen', widgets => [$widget]}],
        };
        my $error = FHEMCMS_ValidateConfig($config, 5);
        return "Ungueltiges Vorlagen-Widget: $error" if (defined($error));
    }
    return undef;
}

sub FHEMCMS_DefaultConfig {
    return {
        schemaVersion => 4,
        theme => 'dark',
        pages => [{id => 'start', title => 'Start', widgets => []}],
    };
}

sub FHEMCMS_EnsureConfig {
    my ($name, $dataDir, $created) = @_;
    my $file = File::Spec->catfile($dataDir, 'config.json');
    return undef if (-e $file || -l $file);
    return 'Live-Konfiguration fehlt im bestehenden CMS-Datenverzeichnis; Sicherung pruefen'
        if (!$created);
    # This identifier separates browser preferences, not authentication or authorization.
    my $identity = sha256_hex(join(':', $dataDir, $$, Time::HiRes::time(),
        map { int(rand(4294967296)) } 1 .. 4));
    my $identityPath = File::Spec->catfile($dataDir, 'setup-identity');
    my $identityFile;
    return "Einrichtungskennung konnte nicht angelegt werden: $!"
        if (!sysopen($identityFile, $identityPath, O_WRONLY | O_CREAT | O_EXCL, 0640));
    binmode($identityFile, ':raw');
    my $identityWritten = print($identityFile $identity);
    my $identityClosed = close($identityFile);
    return "Einrichtungskennung konnte nicht geschrieben werden: $!" if (!$identityWritten || !$identityClosed);
    my $config = {
        schemaVersion => 5,
        theme => 'liquid-glass',
        settings => {layoutMode => 'grid', gridColumns => 12},
        navigation => {orientation => 'horizontal', grid => {col => 1, row => 1, w => 12, h => 1}},
        pages => [{id => 'start', title => 'Start', widgets => []}],
    };
    my $error = FHEMCMS_ValidateConfig($config, 5);
    return $error if (defined($error));
    my $text = JSON::PP->new->utf8->canonical->pretty->encode($config);
    my $out;
    return "Live-Konfiguration konnte nicht angelegt werden: $!"
        if (!sysopen($out, $file, O_WRONLY | O_CREAT | O_EXCL, 0640));
    binmode($out, ':raw');
    my $written = print {$out} $text;
    my $synced = $written && $out->sync();
    my $closed = close($out);
    if (!$written || !$synced || !$closed) {
        my $reason = "$!";
        unlink($file) or Log3('FHEMCMS', 1, "FHEMCMS: unvollstaendige Konfiguration konnte nicht entfernt werden: $!");
        return "Live-Konfiguration konnte nicht geschrieben werden: $reason";
    }
    return undef;
}

# Migriert Version 1 (Widget-IDs), Version 2 (48 Spalten) und Version 3 (Theme-Feld).
sub FHEMCMS_MigrateConfig {
    my ($config) = @_;
    return $config if (ref($config) ne 'HASH' || !defined($config->{schemaVersion})
        || ref($config->{schemaVersion}));
    return $config if (ref($config->{pages}) ne 'ARRAY');

    if ($config->{schemaVersion} eq '1') {
        for my $page (@{$config->{pages}}) {
            next if (ref($page) ne 'HASH' || ref($page->{widgets}) ne 'ARRAY');
            my $n = 0;
            for my $widget (@{$page->{widgets}}) {
                $n++;
                $widget->{id} = "w$n" if (ref($widget) eq 'HASH' && !exists($widget->{id}));
            }
        }
        $config->{schemaVersion} = 2;
    }

    if ($config->{schemaVersion} eq '2') {
        for my $page (@{$config->{pages}}) {
            next if (ref($page) ne 'HASH' || ref($page->{widgets}) ne 'ARRAY');
            for my $widget (@{$page->{widgets}}) {
                next if (ref($widget) ne 'HASH' || ref($widget->{grid}) ne 'HASH');
                $widget->{grid}{col} = ($widget->{grid}{col} - 1) * 4 + 1
                    if (defined($widget->{grid}{col}) && !ref($widget->{grid}{col})
                        && $widget->{grid}{col} =~ /\A[0-9]+\z/);
                $widget->{grid}{w} *= 4 if (defined($widget->{grid}{w}) && !ref($widget->{grid}{w})
                    && $widget->{grid}{w} =~ /\A[0-9]+\z/);
            }
        }
        if (ref($config->{navigation}) eq 'HASH' && ref($config->{navigation}{grid}) eq 'HASH') {
            $config->{navigation}{grid}{col} = ($config->{navigation}{grid}{col} - 1) * 4 + 1
                if (defined($config->{navigation}{grid}{col}) && !ref($config->{navigation}{grid}{col})
                    && $config->{navigation}{grid}{col} =~ /\A[0-9]+\z/);
            $config->{navigation}{grid}{w} *= 4
                if (defined($config->{navigation}{grid}{w}) && !ref($config->{navigation}{grid}{w})
                    && $config->{navigation}{grid}{w} =~ /\A[0-9]+\z/);
        }
        $config->{schemaVersion} = 3;
    }
    if ($config->{schemaVersion} eq '3') {
        $config->{theme} = 'dark' if (!exists($config->{theme}));
        $config->{schemaVersion} = 4;
    }
    return $config;
}

sub FHEMCMS_ValidateConfig {
    my ($config, $targetSchema) = @_;
    $targetSchema //= 4;
    return 'Nicht unterstuetzter Validierungsvertrag'
        if ($targetSchema ne '4' && $targetSchema ne '5' && $targetSchema ne '6' && $targetSchema ne '7');
    my $fcui = $targetSchema >= 5;
    my $widgetTree = $targetSchema == 7;
    my $id = qr/\A[A-Za-z0-9_-]{1,64}\z/;
    my $fhemName = qr/\A[A-Za-z0-9_.-]{1,128}\z/;

    my $exact = sub {
        my ($ref, $where, $required, $optional) = @_;
        return "$where muss ein Objekt sein" if (ref($ref) ne 'HASH');
        my %ok = map { $_ => 1 } (@{$required}, @{$optional || []});
        for my $key (sort keys %{$ref}) {
            return "Unbekanntes Feld '$key' in $where" if (!$ok{$key});
        }
        for my $key (@{$required}) {
            return "Pflichtfeld '$key' fehlt in $where" if (!exists($ref->{$key}));
        }
        return undef;
    };
    my $isInt = sub {
        my ($v, $min, $max) = @_;
        return defined($v) && !ref($v) && $v =~ /\A[0-9]{1,6}\z/ && $v >= $min && $v <= $max;
    };
    my $isName = sub {
        my ($v) = @_;
        return defined($v) && !ref($v) && $v =~ $fhemName && $v !~ /\A\.{1,2}\z/;
    };
    my $isBool = sub {
        my ($v) = @_;
        return JSON::PP::is_bool($v);
    };
    my $scalarJson = JSON::PP->new->allow_nonref;
    my $isPixelInt = sub {
        my ($v, $min, $max) = @_;
        return defined($v) && !ref($v) && $scalarJson->encode($v) =~ /\A[0-9]{1,6}\z/
            && $v >= $min && $v <= $max;
    };

    my $columns = 48;
    my $checkGrid = sub {
        my ($grid) = @_;
        my $gridError = $exact->($grid, 'grid', ['col', 'row', 'w', 'h']);
        return $gridError if ($gridError);
        return 'Ungueltige Rasterwerte'
            if (!$isInt->($grid->{col}, 1, $columns) || !$isInt->($grid->{row}, 1, 1000)
                || !$isInt->($grid->{w}, 1, $columns) || !$isInt->($grid->{h}, 1, 1000)
                || $grid->{col} + $grid->{w} > $columns + 1
                || ($fcui && $grid->{row} + $grid->{h} > 1001));
        return undef;
    };

    my $validateCanvas = sub {
        my ($canvas) = @_;
        my $error = $exact->($canvas, 'canvas', ['width', 'height'], ['scaling', 'snapGrid', 'mobileBehavior']);
        return $error if ($error);
        for my $dim ('width', 'height') {
            return "Ungueltiger Wert fuer canvas.$dim" if (!$isPixelInt->($canvas->{$dim}, 200, 7680));
        }
        return 'Ungueltiger Wert fuer canvas.scaling'
            if (exists($canvas->{scaling}) && (!defined($canvas->{scaling}) || ref($canvas->{scaling})
                || $canvas->{scaling} !~ /\A(?:fit|width|none)\z/));
        if (exists($canvas->{snapGrid})) {
            my $snap = $canvas->{snapGrid};
            return 'Ungueltiger Wert fuer canvas.snapGrid'
                if (!$isPixelInt->($snap, 1, 20) || ($snap != 1 && $snap != 5 && $snap != 10 && $snap != 20));
        }
        return 'Ungueltiger Wert fuer canvas.mobileBehavior'
            if (exists($canvas->{mobileBehavior}) && (!defined($canvas->{mobileBehavior}) || ref($canvas->{mobileBehavior})
                || $canvas->{mobileBehavior} !~ /\A(?:stack|scale)\z/));
        return undef;
    };
    my $validateNavigationRect = sub {
        my ($rect, $canvas) = @_;
        my $error = $exact->($rect, 'navigationRect', ['x', 'y', 'w', 'h'], []);
        return $error if ($error);
        return 'Ungueltige Freeform-Geometrie der Navigation'
            if (!$isPixelInt->($rect->{x}, 0, $canvas->{width}) || !$isPixelInt->($rect->{y}, 0, $canvas->{height})
                || !$isPixelInt->($rect->{w}, 10, $canvas->{width}) || !$isPixelInt->($rect->{h}, 10, $canvas->{height})
                || $rect->{x} + $rect->{w} > $canvas->{width} || $rect->{y} + $rect->{h} > $canvas->{height});
        return undef;
    };
    my $err = $exact->($config, 'Konfiguration', ['schemaVersion', 'pages'], ['navigation', 'theme', 'settings']);
    return $err if ($err);
    return 'Nicht unterstuetzte schemaVersion'
        if (!$isInt->($config->{schemaVersion}, $targetSchema, $targetSchema));
    if (exists($config->{settings})) {
        my @settings = ('showFrames', 'layoutMode', 'gridColumns', 'titleAlign');
        push(@settings, 'sharedBackground', 'liquidIntensity', 'liquidTransparency') if ($fcui);
        push(@settings, 'pageCanvas', 'pageNavigationRect') if ($fcui);
        push(@settings, 'sharedFreeformSize') if ($targetSchema >= 6);
        $err = $exact->($config->{settings}, 'settings', [], \@settings);
        return $err if ($err);
        if (exists($config->{settings}{pageCanvas})) {
            $err = $validateCanvas->($config->{settings}{pageCanvas});
            return $err if ($err);
        }
        if (exists($config->{settings}{pageNavigationRect})) {
            return 'Gemeinsame Navigation erfordert eine Seitengroesse' if (!exists($config->{settings}{pageCanvas}));
            $err = $validateNavigationRect->($config->{settings}{pageNavigationRect}, $config->{settings}{pageCanvas});
            return $err if ($err);
        }
        return 'Ungueltiger Wert fuer layoutMode'
            if (exists($config->{settings}{layoutMode}) && (ref($config->{settings}{layoutMode})
                || !defined($config->{settings}{layoutMode})
                || $config->{settings}{layoutMode} !~ /\A(?:grid|flow|masonry|free)\z/));
        return 'Ungueltiger Wert fuer gridColumns'
            if (exists($config->{settings}{gridColumns}) && (ref($config->{settings}{gridColumns})
                || !defined($config->{settings}{gridColumns})
                || ($fcui
                    ? $config->{settings}{gridColumns} !~ /\A(?:12|24|48|96|192)\z/
                    : $config->{settings}{gridColumns} !~ /\A(?:12|24|48)\z/)));
        return 'Ungueltiger Wert fuer showFrames'
            if (exists($config->{settings}{showFrames}) && !$isBool->($config->{settings}{showFrames}));
        return 'Ungueltiger Wert fuer sharedBackground'
            if (exists($config->{settings}{sharedBackground}) && !$isBool->($config->{settings}{sharedBackground}));
        return 'Ungueltiger Wert fuer sharedFreeformSize'
            if (exists($config->{settings}{sharedFreeformSize}) && !$isBool->($config->{settings}{sharedFreeformSize}));
        for my $key ('liquidIntensity', 'liquidTransparency') {
            return "Ungueltiger Wert fuer $key"
                if (exists($config->{settings}{$key}) && !$isInt->($config->{settings}{$key}, 0, 100));
        }
        return 'Ungueltiger Wert fuer titleAlign'
            if (exists($config->{settings}{titleAlign}) && (ref($config->{settings}{titleAlign})
                || !defined($config->{settings}{titleAlign})
                || $config->{settings}{titleAlign} !~ /\A(?:left|center|right)\z/));
    }
    if ($fcui) {
        return "Schema $targetSchema erfordert Navigation und 12, 24, 48, 96 oder 192 Rasterspalten"
            if (!exists($config->{navigation}) || !exists($config->{settings})
                || !defined($config->{settings}{layoutMode})
                || $config->{settings}{layoutMode} ne 'grid'
                || !defined($config->{settings}{gridColumns}));
        $columns = $config->{settings}{gridColumns};
    }
    return 'Ungueltiges Theme'
        if (exists($config->{theme}) && (ref($config->{theme}) || !defined($config->{theme})
            || $config->{theme} !~ ($fcui ? qr/\A(?:dark|light|liquid-glass|oled-black|catppuccin-mocha)\z/ : qr/\A(?:dark|light)\z/)));
    if (exists($config->{navigation})) {
        $err = $exact->($config->{navigation}, 'navigation', ['orientation', 'grid'], ['items', 'itemWidth', 'itemHeight', 'style']);
        return $err if ($err);
        return 'Ungueltige Ausrichtung der Navigation'
            if (ref($config->{navigation}{orientation}) || !defined($config->{navigation}{orientation})
                || $config->{navigation}{orientation} !~ /\A(?:horizontal|vertical)\z/);
        return 'Ungueltiger Navigationsstil'
            if (exists($config->{navigation}{style}) && (!$fcui || ref($config->{navigation}{style})
                || !defined($config->{navigation}{style})
                || $config->{navigation}{style} !~ /\A(?:classic|tabs|underline|cards)\z/));
        return 'Ungueltige gemeinsame Breite'
            if (exists($config->{navigation}{itemWidth}) && !$isInt->($config->{navigation}{itemWidth}, 40, 600));
        return 'Ungueltige gemeinsame Hoehe'
            if (exists($config->{navigation}{itemHeight}) && !$isInt->($config->{navigation}{itemHeight}, 24, 200));
        $err = $checkGrid->($config->{navigation}{grid});
        return $err if ($err);
        if (exists($config->{navigation}{items})) {
            my $items = $config->{navigation}{items};
            return 'navigation.items muss eine Liste mit hoechstens 50 Eintraegen sein'
                if (ref($items) ne 'ARRAY' || @{$items} > 50);
            my %known = ref($config->{pages}) eq 'ARRAY'
                ? map { (ref($_) eq 'HASH' && defined($_->{id}) && !ref($_->{id})) ? ($_->{id} => 1) : () } @{$config->{pages}}
                : ();
            my %seenItem;
            for my $item (@{$items}) {
                $err = $exact->($item, 'Navigationseintrag', ['page'], ['label', 'width', 'height', 'hidden', 'icon', 'display']);
                return $err if ($err);
                return 'Navigationseintrag verweist auf eine unbekannte Seite'
                    if (ref($item->{page}) || !defined($item->{page}) || !$known{$item->{page}});
                return 'Doppelter Navigationseintrag' if ($seenItem{$item->{page}}++);
                return 'Ungueltige Beschriftung'
                    if (exists($item->{label}) && (ref($item->{label}) || !defined($item->{label})
                        || length($item->{label}) < 1 || length($item->{label}) > 64
                        || $item->{label} =~ /[\x00-\x1f\x7f]/));
                return 'Ungueltiges Navigationsicon'
                    if (exists($item->{icon}) && (ref($item->{icon}) || !defined($item->{icon})
                        || $item->{icon} !~ $FHEMCMS_ICON_NAME));
                return 'Ungueltige Navigationsanzeige'
                    if (exists($item->{display}) && (ref($item->{display}) || !defined($item->{display})
                        || $item->{display} !~ /\A(?:text|icon|both)\z/
                        || ($item->{display} ne 'text' && !exists($item->{icon}))));
                return 'Ungueltige Breite'
                    if (exists($item->{width}) && !$isInt->($item->{width}, 40, 600));
                return 'Ungueltige Hoehe'
                    if (exists($item->{height}) && !$isInt->($item->{height}, 24, 200));
                return 'Ungueltiger Wert fuer hidden'
                    if (exists($item->{hidden}) && !$isBool->($item->{hidden}));
            }
        }
    }
    return 'pages muss eine Liste mit 1 bis 50 Seiten sein'
        if (ref($config->{pages}) ne 'ARRAY' || @{$config->{pages}} < 1 || @{$config->{pages}} > 50);

    my %pageIds;
    for my $page (@{$config->{pages}}) {
        my @pageFields = $fcui ? ('background', 'kiosk', 'overrideBackground') : ();
        push(@pageFields, 'layoutMode', 'canvas', 'navigationRect', 'renderAsPins', 'backgroundDim') if ($targetSchema >= 6);
        $err = $exact->($page, 'Seite', ['id', 'title', 'widgets'], \@pageFields);
        return $err if ($err);
        return 'Ungueltige Hintergrundvererbung'
            if (exists($page->{overrideBackground}) && !$isBool->($page->{overrideBackground}));
        return 'Ungueltiger Kioskmodus der Seite'
            if (exists($page->{kiosk}) && !$isBool->($page->{kiosk}));
        return 'Ungueltiger Layoutmodus der Seite'
            if (exists($page->{layoutMode}) && (!defined($page->{layoutMode}) || ref($page->{layoutMode})
                || $page->{layoutMode} !~ /\A(?:grid|freeform)\z/));
        my $freeform = ($page->{layoutMode} // 'grid') eq 'freeform';
        for my $field ('renderAsPins', 'backgroundDim') {
            return "$field ist nur auf Freeform-Seiten erlaubt"
                if (!$freeform && exists($page->{$field}));
        }
        return 'Ungueltiger Wert fuer renderAsPins'
            if (exists($page->{renderAsPins}) && !$isBool->($page->{renderAsPins}));
        if (exists($page->{backgroundDim})) {
            my $dim = $page->{backgroundDim};
            return 'Ungueltiger Wert fuer backgroundDim'
                if (!defined($dim) || ref($dim)
                    || $scalarJson->encode($dim) !~ /\A(?:0(?:\.[0-9]+)?|[1-9][0-9]*(?:\.[0-9]+)?)(?:[eE][+-]?[0-9]+)?\z/
                    || $dim < 0 || $dim > 0.5);
        }
        my $canvas = $page->{canvas};
        if ($freeform) {
            $err = $validateCanvas->($canvas);
            return $err if ($err);
            if (exists($page->{navigationRect})) {
                $err = $validateNavigationRect->($page->{navigationRect}, $canvas);
                return $err if ($err);
            }
        } elsif (exists($page->{canvas}) || exists($page->{navigationRect})) {
            return 'canvas und navigationRect sind nur auf Freeform-Seiten erlaubt';
        }
        return 'Ungueltiges Hintergrundbild'
            if (exists($page->{background}) && (ref($page->{background}) || !defined($page->{background})
                || $page->{background} !~ m{\Amedia/[0-9a-f]{32}\.(?:png|jpg|gif|webp|svg)\z}));
        return 'Ungueltige Seiten-ID'
            if (ref($page->{id}) || !defined($page->{id}) || $page->{id} !~ $id);
        return "Doppelte Seiten-ID '$page->{id}'" if ($pageIds{$page->{id}}++);
        return 'Ungueltiger Seitentitel'
            if (ref($page->{title}) || !defined($page->{title})
                || length($page->{title}) < 1 || length($page->{title}) > 128
                || $page->{title} =~ /[\x00-\x1f\x7f]/);
        return 'widgets muss eine Liste mit hoechstens 200 Eintraegen sein'
            if (ref($page->{widgets}) ne 'ARRAY' || @{$page->{widgets}} > 200);
        if ($widgetTree) {
            $err = FHEMCMS_ValidateWidgetTree($page->{widgets});
            return "Ungueltiger Widget-Verbund: $err" if (defined($err));
        }

        my %widgetIds;
        my ($conditionRules, $conditionRegex) = (0, 0);
        my @targetGrids = $fcui ? ($config->{navigation}{grid}) : ();
        my $widgetExact = sub {
            my ($widget, $where, $required, $optional) = @_;
            $optional = [@{$optional}, 'showOnPin', 'visibility', 'subtitle'] if ($fcui);
            $optional = [@{$optional}, 'placement', 'responsive'] if ($widgetTree);
            return $exact->($widget, $where, $required, $optional) if (!$freeform);
            return $exact->($widget, $where, ['rect', grep { $_ ne 'grid' } @{$required}],
                [@{$optional}, 'grid', 'hideOnMobile', 'forceCard', 'position', 'groupId']);
        };
        for my $widget (@{$page->{widgets}}) {
            return 'Widget muss ein Objekt sein' if (ref($widget) ne 'HASH');
            return 'Ungueltige Widget-Gruppe'
                if (exists($widget->{groupId}) && (!$freeform || ref($widget->{groupId})
                    || !defined($widget->{groupId})
                    || $scalarJson->encode($widget->{groupId}) !~ /\A"[A-Za-z0-9_-]{1,64}"\z/));
            if ($fcui && exists($widget->{visibility})) {
                my $visibility = $widget->{visibility};
                $err = $exact->($visibility, 'Sichtbarkeit', ['condition', 'mode'], []);
                return $err if ($err);
                return 'Ungueltiger Sichtbarkeitsmodus'
                    if (ref($visibility->{mode}) || !defined($visibility->{mode})
                        || $visibility->{mode} !~ /\A(?:collapse|keep-space)\z/);
                $err = FHEMCMS_ValidateCondition($visibility->{condition});
                return $err if ($err);
            }
            if (exists($widget->{position})) {
                return 'Pin-Positionen sind nur auf Freeform-Seiten erlaubt' if (!$freeform);
                my $position = $widget->{position};
                $err = $exact->($position, 'Pin-Position', ['centerX', 'centerY'], []);
                return $err if ($err);
                for my $axis ('centerX', 'centerY') {
                    my $value = $position->{$axis};
                    return 'Ungueltige prozentuale Pin-Position'
                        if (!defined($value) || ref($value)
                            || $scalarJson->encode($value) !~ /\A(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?\z/
                            || $value < 0 || $value > 100
                            || abs($value * 100 - int($value * 100 + 0.5)) > 0.00000001);
                }
            }
            return 'Ungueltiger Wert fuer forceCard'
                if (exists($widget->{forceCard}) && (!$freeform || !$isBool->($widget->{forceCard})));
            return 'Unbekannter Widget-Typ'
                if (ref($widget->{type}) || !defined($widget->{type})
                    || ($widget->{type} ne 'fhem-value' && $widget->{type} ne 'thermostat'
                        && $widget->{type} ne 'text' && $widget->{type} ne 'fhem-html'
                        && $widget->{type} ne 'fhem-switch' && $widget->{type} ne 'fhem-button'
                        && $widget->{type} ne 'fhem-clock' && $widget->{type} ne 'fhem-icon'
                        && $widget->{type} ne 'fhem-table' && $widget->{type} ne 'fhem-slider'
                        && $widget->{type} ne 'fhem-select'
                        && $widget->{type} ne 'fhem-chart' && $widget->{type} ne 'fhem-solarflow'
                        && !($fcui && ($widget->{type} eq 'fhem-link' || $widget->{type} eq 'fhem-calllist'
                            || $widget->{type} eq 'fhem-solar-energy' || $widget->{type} eq 'fhem-volvoconnect'
                            || $widget->{type} eq 'weather' || $widget->{type} eq 'fhem-graph'
                            || $widget->{type} eq 'system-monitor' || $widget->{type} eq 'smart-card' || $widget->{type} eq 'fhem-gauge'
                            || $widget->{type} eq 'battery-overview' || $widget->{type} eq 'reading-group'
                            || $widget->{type} eq 'fhem-light' || $widget->{type} eq 'fhem-slideshow'
                            || $widget->{type} eq 'network-map' || $widget->{type} eq 'sat-receiver'
                            || ($widgetTree && $widget->{type} eq 'fhem-container')))));

            if ($widget->{type} eq 'fhem-container') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'grid'], ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'sat-receiver') {
                return 'Ungueltiger Receiver-Quellentyp'
                    if (exists($widget->{sourceType}) && (!defined($widget->{sourceType}) || ref($widget->{sourceType})
                        || $widget->{sourceType} !~ /\A(?:enigma2|satip)\z/));
                my $satip = ($widget->{sourceType} // 'enigma2') eq 'satip';
                $err = $widgetExact->($widget, 'Widget',
                    $satip ? ['id', 'type', 'grid', 'sourceType', 'satipHost', 'satipName', 'satipCap']
                        : ['id', 'type', 'device', 'grid'],
                    $satip ? ['title', 'showTitle', 'mediaMode', 'satipScan', 'satipAudio', 'satipSources', 'satipSatellites', 'satipIncludeData']
                        : ['title', 'showTitle', 'streamMode', 'sourceType', 'mediaMode']);
                return $err if ($err);
                if ($satip) {
                    return 'Ungueltige SAT>IP-Datendienstoption' if (exists($widget->{satipIncludeData})
                        && !JSON::PP::is_bool($widget->{satipIncludeData}));
                    return 'Ungueltige SAT>IP-Adresse' if (!FHEMCMS_NetworkProbePrivateIp($widget->{satipHost}));
                    return 'Ungueltiger SAT>IP-Name'
                        if (!defined($widget->{satipName}) || ref($widget->{satipName})
                            || length($widget->{satipName}) < 1 || length($widget->{satipName}) > 256
                            || $widget->{satipName} =~ /[\x00-\x1f\x7f]/);
                    my (undef, $capError) = FHEMCMS_SatCapabilities($widget->{satipCap});
                    return $capError if (defined($capError));
                    if (exists($widget->{satipSources})) {
                        return 'Ungueltige SAT>IP-Quellenauswahl' if (!defined($widget->{satipSources}));
                        my (undef, $sourceError) = FHEMCMS::SatScan::sources($widget->{satipSources});
                        return $sourceError if (defined($sourceError));
                    }
                    if (exists($widget->{satipSatellites})) {
                        my (undef, $selectionError) = FHEMCMS::SatScan::new($widget->{satipSatellites}, [1]);
                        return $selectionError if (defined($selectionError));
                    }
                    return 'Ungueltige SAT>IP-Suchlaufkennung' if (exists($widget->{satipScan})
                        && (!defined($widget->{satipScan}) || ref($widget->{satipScan})
                            || $widget->{satipScan} !~ /\A[0-9a-f]{64}\z/));
                    return 'Ungueltiger SAT>IP-Audiomodus' if (exists($widget->{satipAudio})
                        && (!defined($widget->{satipAudio}) || ref($widget->{satipAudio})
                            || $widget->{satipAudio} !~ /\A(?:standard|ac3)\z/));
                } else {
                    return 'Ungueltiges Receiver-Device' if (!$isName->($widget->{device}));
                    return 'Ungueltiger Receiver-Streammodus' if (exists($widget->{streamMode})
                        && (!defined($widget->{streamMode}) || ref($widget->{streamMode})
                            || $widget->{streamMode} !~ /\A(?:transcoded|original)\z/));
                }
                return 'Ungueltiger Receiver-Medienmodus' if (exists($widget->{mediaMode})
                    && (!defined($widget->{mediaMode}) || ref($widget->{mediaMode})
                        || $widget->{mediaMode} !~ /\A(?:tv|radio)\z/));
            } elsif ($widget->{type} eq 'network-map') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'grid'],
                    ['title', 'showTitle', 'subnet', 'routerDevice', 'routerRefreshMinutes', 'primaryDevice']);
                return 'Ungueltiger Netzwerk-Scanbereich'
                    if (exists($widget->{subnet}) && (!defined($widget->{subnet}) || ref($widget->{subnet})
                        || ($widget->{subnet} ne '' && defined(FHEMCMS_NetworkSubnetError($widget->{subnet})))));
                return 'Ungueltiges FritzSmart-Device'
                    if (exists($widget->{routerDevice}) && (!defined($widget->{routerDevice})
                        || ref($widget->{routerDevice}) || ($widget->{routerDevice} ne ''
                            && !FHEMCMS_ValidName($widget->{routerDevice}))));
                return 'Ungueltiges Mesh-Aktualisierungsintervall'
                    if (exists($widget->{routerRefreshMinutes}) && (ref($widget->{routerRefreshMinutes})
                        || $widget->{routerRefreshMinutes} !~ /\A(?:5|15|30|60)\z/));
                return 'Ungueltige Hauptbox'
                    if (exists($widget->{primaryDevice}) && (!defined($widget->{primaryDevice})
                        || ref($widget->{primaryDevice}) || length($widget->{primaryDevice}) > 200
                        || $widget->{primaryDevice} !~ /\A(?:source|id:[A-Za-z0-9._:-]{1,64}|mac:(?:[0-9A-F]{2}:){5}[0-9A-F]{2}|mesh:[A-Za-z0-9._-]{1,128}:landevice[0-9]{1,10})\z/));
            } elsif ($widget->{type} eq 'text') {
                my $body = exists($widget->{html}) ? 'html' : 'markdown';
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', $body, 'grid'], ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'fhem-html') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'html', 'devices', 'grid'], ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'fhem-link') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'links', 'grid'], ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'fhem-value') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'reading', 'grid'],
                    ['title', 'showTitle', 'unit', 'icon', 'showSparkline', 'range']);
            } elsif ($widget->{type} eq 'fhem-gauge') {
                $err = $widgetExact->($widget, 'Widget',
                    [qw(id type device reading style min max colorStart colorEnd grid)], ['title', 'showTitle', 'unit']);
            } elsif ($widget->{type} eq 'smart-card') {
                if (defined($widget->{variant}) && !ref($widget->{variant}) && $widget->{variant} eq 'cover') {
                    $err = $widgetExact->($widget, 'Widget',
                        [qw(id type variant device reading positionCommand upCommand stopCommand downCommand grid)],
                        ['title', 'subtitle', 'showTitle', 'icon']);
                } else {
                    my @optional = qw(title subtitle showTitle showStatusText unit icon openValue closedValue humidityReading);
                    push @optional, qw(showSparkline range)
                        if (defined($widget->{variant}) && !ref($widget->{variant}) && $widget->{variant} eq 'climate');
                    $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'variant', 'device', 'reading', 'grid'], \@optional);
                }
            } elsif ($widget->{type} eq 'fhem-switch') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'reading', 'on', 'off', 'grid'],
                    ['title', 'subtitle', 'showTitle', 'icon', 'iconOff', 'label', 'showLabel', 'variant']);
            } elsif ($widget->{type} eq 'fhem-light') {
                $err = $widgetExact->($widget, 'Widget',
                    ['id', 'type', 'device', 'reading', 'on', 'off', 'onValue', 'offValue', 'controls', 'grid'],
                    ['title', 'subtitle', 'showTitle', 'presets']);
            } elsif ($widget->{type} eq 'fhem-button') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'command', 'grid'],
                    ['title', 'showTitle', 'label', 'icon', 'showLabel']);
            } elsif ($widget->{type} eq 'fhem-clock') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'style', 'showSeconds', 'showDate', 'showWeekday', 'grid'],
                    ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'fhem-slideshow') {
                $err = $widgetExact->($widget, 'Widget',
                    ['id', 'type', 'source', 'fit', 'background', 'autoplay', 'interval', 'transition', 'arrows', 'dots', 'grid'],
                    ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'weather') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'config', 'grid'], []);
            } elsif ($widget->{type} eq 'system-monitor') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'systemDevice', 'grid'], ['title', 'showTitle', 'hiddenMetrics', 'metricMappings']);
            } elsif ($widget->{type} eq 'battery-overview') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'grid'],
                    ['title', 'showTitle', 'layout', 'decimals', 'hiddenItems']);
                return 'Ungueltige Batterieansicht' if (exists($widget->{layout})
                    && (!defined($widget->{layout}) || ref($widget->{layout}) || $widget->{layout} !~ /\A(?:table|tiles)\z/));
                return 'Ungueltige Nachkommastellen' if (exists($widget->{decimals})
                    && (!defined($widget->{decimals}) || ref($widget->{decimals})
                        || $scalarJson->encode($widget->{decimals}) !~ /\A[0-3]\z/));
                if (exists($widget->{hiddenItems})) {
                    return 'Ungueltige ausgeblendete Batterien'
                        if (ref($widget->{hiddenItems}) ne 'ARRAY' || @{$widget->{hiddenItems}} > 1000);
                    my %seen;
                    for my $item (@{$widget->{hiddenItems}}) {
                        my $itemError = $exact->($item, 'Batterie-Ausblendregel', [qw(device reading)], []);
                        return $itemError if (defined($itemError));
                        return 'Ungueltige ausgeblendete Batterie'
                            if (!$isName->($item->{device}) || !defined($item->{reading}) || ref($item->{reading})
                                || $item->{reading} ne '' || $seen{$item->{device}}++);
                    }
                }
            } elsif ($widget->{type} eq 'reading-group') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'topic', 'layout', 'showGraphs', 'grid'],
                    ['title', 'showTitle', 'hiddenItems', 'groupName', 'showSwitches', 'showRoom', 'showReadingNames', 'decimals']);
            } elsif ($widget->{type} eq 'fhem-icon') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'reading', 'states', 'grid'], ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'fhem-table') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'rows', 'grid'], ['title', 'showTitle', 'deviceLabel', 'sum', 'sumLabel', 'hideHeader', 'valueLabel', 'hideValueLabel', 'hideSumLabel', 'sumUnit']);
            } elsif ($widget->{type} eq 'fhem-chart') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'reading', 'grid'],
                    ['title', 'showTitle', 'unit', 'range', 'granularity', 'source']);
            } elsif ($widget->{type} eq 'fhem-graph') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'series', 'chartType', 'aggregation', 'range', 'granularity', 'grid'],
                    ['title', 'showTitle', 'axisLabelX', 'axisLabelLeft', 'axisLabelRight', 'showGrid', 'showPieLabels', 'stackLinear']);
            } elsif ($widget->{type} eq 'fhem-calllist') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'limit', 'columns', 'grid'], ['title', 'showTitle']);
            } elsif ($widget->{type} eq 'fhem-volvoconnect') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'grid'],
                    ['title', 'showTitle', 'showGallery', 'showDetails', 'groupOrder', 'hiddenGroups', 'hiddenReadings', 'cardSizes', 'cardGrid', 'cardPositions']);
            } elsif ($widget->{type} eq 'fhem-solar-energy') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'readings', 'sections', 'grid'],
                    ['title', 'showTitle', 'powerUnit', 'powerUnits', 'energyUnit', 'gridSign', 'batterySign', 'gridMode', 'batteryMode', 'threshold', 'deriveHome', 'homeMode', 'showAutarky', 'pvLabel', 'pvPeakW', 'batteryMaxW', 'pvExpanded', 'consumersExpanded', 'animationEnabled', 'layoutVariant', 'readingFormat', 'liveVariantSwitch', 'pvSources', 'consumers', 'history']);
            } elsif ($widget->{type} eq 'fhem-solarflow') {
                # 'device' mit Reading-Namen als Text ist das aeltere Format (ein gemeinsames Device);
                # invertGrid/invertBattery sind veraltet und wirkungslos, bleiben aber fuer gespeicherte Entwuerfe gueltig.
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'readings', 'grid'],
                    ['title', 'showTitle', 'device', 'unit', 'powerUnits', 'gridSign', 'batterySign', 'invertGrid', 'invertBattery', 'threshold', 'deriveHome']);
            } elsif ($widget->{type} eq 'fhem-slider') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'command', 'reading', 'grid'], ['title', 'showTitle', 'range']);
            } elsif ($widget->{type} eq 'fhem-select') {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'command', 'reading', 'mode', 'grid'],
                    ['title', 'showTitle', 'labels']);
            } else {
                $err = $widgetExact->($widget, 'Widget', ['id', 'type', 'device', 'grid', 'readings'],
                    ['title', 'showTitle', 'targetCommand', 'targetDevice', 'targetRange', 'modeCommand', 'modeDevice', 'readingDevices', 'valveLabels', 'valveOrder']);
            }
            return $err if ($err);

            if ($widget->{type} eq 'fhem-solar-energy' || $widget->{type} eq 'fhem-solarflow') {
                if (exists($widget->{powerUnits})) {
                    my @powerFields = ('pv', 'home', 'grid', 'battery');
                    push(@powerFields, 'gridImport', 'gridExport', 'batteryCharge', 'batteryDischarge')
                        if ($widget->{type} eq 'fhem-solar-energy');
                    $err = $exact->($widget->{powerUnits}, 'powerUnits', [], \@powerFields);
                    return $err if ($err);
                    for my $field (keys %{$widget->{powerUnits}}) {
                        my $unit = $widget->{powerUnits}{$field};
                        return "Ungueltige Leistungseinheit fuer $field"
                            if (!defined($unit) || ref($unit)
                                || ($unit !~ /\A(?:W|kW)\z/
                                    && !($widget->{type} eq 'fhem-solar-energy' && $unit eq 'auto')));
                    }
                }
                for my $spec (['gridSign', qr/\A(?:export-positive|import-positive)\z/],
                    ['batterySign', qr/\A(?:charge-positive|discharge-positive)\z/]) {
                    my ($field, $pattern) = @{$spec};
                    return "Ungueltiger Wert fuer $field"
                        if (exists($widget->{$field}) && (!defined($widget->{$field}) || ref($widget->{$field})
                            || $widget->{$field} !~ $pattern));
                }
            }

            return 'Ungueltiger Untertitel'
                if (exists($widget->{subtitle})
                    && (!defined($widget->{subtitle}) || ref($widget->{subtitle})
                        || $scalarJson->encode($widget->{subtitle}) !~ /\A"/
                        || length($widget->{subtitle}) < 1 || length($widget->{subtitle}) > 64
                        || $widget->{subtitle} =~ /[\x00-\x1f\x7f]/));

            return 'Ungueltige Widget-ID'
                if (ref($widget->{id}) || !defined($widget->{id}) || $widget->{id} !~ $id);
            return 'Widget-ID __nav ist fuer die Navigation reserviert'
                if ($fcui && $widget->{id} eq '__nav');
            return "Doppelte Widget-ID '$widget->{id}'" if ($widgetIds{$widget->{id}}++);
            return 'Ungueltiger Widget-Titel'
                if (exists($widget->{title})
                    && (ref($widget->{title}) || !defined($widget->{title})
                        || length($widget->{title}) > 64 || $widget->{title} =~ /[\x00-\x1f\x7f]/));
            return 'Ungueltiger Wert fuer showTitle'
                if (exists($widget->{showTitle}) && !$isBool->($widget->{showTitle}));

            if ($widget->{type} eq 'text' && exists($widget->{html})) {
                my $htmlError = FHEMCMS_ValidateHtml($widget->{html});
                return "Ungueltiger HTML-Text: $htmlError" if (defined($htmlError));
                my %placeholderDevice = map { $_ => 1 } ($widget->{html} =~ /\{\{\s*([A-Za-z0-9_.-]+):/g);
                return 'Zu viele Devices in Platzhaltern (hoechstens 20)' if (keys(%placeholderDevice) > 20);
            } elsif ($widget->{type} eq 'text') {
                my $text = $widget->{markdown};
                return 'Ungueltiger Markdown-Text'
                    if (ref($text) || !defined($text) || length($text) > $FHEMCMS_MAX_TEXT
                        || $text =~ /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/);
            } elsif ($widget->{type} eq 'fhem-html') {
                my $freeError = FHEMCMS_ValidateFreeHtml($widget->{html});
                return "Ungueltiger HTML-Code: $freeError" if (defined($freeError));
                return 'devices muss eine Liste mit hoechstens 20 Devices sein'
                    if (ref($widget->{devices}) ne 'ARRAY' || @{$widget->{devices}} > 20);
                my %seenDevice;
                for my $name (@{$widget->{devices}}) {
                    return 'Ungueltiger Wert fuer devices' if (!$isName->($name));
                    return 'Doppeltes Device in devices' if ($seenDevice{$name}++);
                }
            } elsif ($widget->{type} eq 'fhem-link') {
                my $linkError = FHEMCMS_ValidateLinks($widget->{links}, $config->{pages});
                return $linkError if (defined($linkError));
            } elsif ($widget->{type} eq 'weather') {
                my $weatherError = FHEMCMS_ValidateWeather($widget->{config}, $exact);
                return $weatherError if (defined($weatherError));
            } elsif ($widget->{type} eq 'system-monitor') {
                return 'Ungueltige Systemquelle'
                    if (!defined($widget->{systemDevice}) || ref($widget->{systemDevice})
                        || ($widget->{systemDevice} ne '' && !$isName->($widget->{systemDevice})));
                my %allowed = map { $_ => 1 } qw(fhemuptime_text uptime_text loadavg stat_cpu_text cpu_temp ram swap root network);
                if (exists($widget->{metricMappings})) {
                    return 'Ungueltige Wertezuordnungen'
                        if (ref($widget->{metricMappings}) ne 'ARRAY' || @{$widget->{metricMappings}} > 21);
                    my %seenMapping;
                    my %units = map { $_ => 1 } ('', '%', "\x{00b0}C", qw(B KiB MiB GiB MB GB B/s KiB/s MiB/s kB/s Mbit/s s W));
                    my $customCount = 0;
                    for my $mapping (@{$widget->{metricMappings}}) {
                        my $mappingError = $exact->($mapping, 'Wertezuordnung',
                            [qw(key label reading unit)], [qw(totalReading secondaryReading secondaryUnit additionalReadings)]);
                        return $mappingError if (defined($mappingError));
                        my $key = $mapping->{key};
                        return 'Ungueltiger Werteschluessel'
                            if (!defined($key) || ref($key)
                                || (!$allowed{$key} && $key !~ /^custom-[A-Za-z0-9_-]{1,40}$/)
                                || $seenMapping{$key}++);
                        if ($key =~ /^custom-/) {
                            return 'Hoechstens zwoelf weitere Werteboxen erlaubt' if (++$customCount > 12);
                            $allowed{$key} = 1;
                        }
                        return 'Ungueltige Wertebezeichnung'
                            if (!defined($mapping->{label}) || ref($mapping->{label})
                                || $mapping->{label} !~ /\S/ || length($mapping->{label}) > 64
                                || $mapping->{label} =~ /[\x00-\x1f\x7f]/);
                        for my $field (qw(reading totalReading secondaryReading)) {
                            next if (!exists($mapping->{$field}));
                            return 'Ungueltiges Werte-Reading'
                                if (!defined($mapping->{$field}) || ref($mapping->{$field})
                                    || ($mapping->{$field} ne '' && !$isName->($mapping->{$field})));
                        }
                        for my $field (qw(unit secondaryUnit)) {
                            next if (!exists($mapping->{$field}));
                            return 'Ungueltige Werteeinheit'
                                if (!defined($mapping->{$field}) || ref($mapping->{$field}) || !$units{$mapping->{$field}});
                        }
                        if (exists($mapping->{additionalReadings})) {
                            return 'Ungueltige weitere Datenreihen'
                                if (ref($mapping->{additionalReadings}) ne 'ARRAY'
                                    || (defined($mapping->{secondaryReading}) && $mapping->{secondaryReading} ne ''));
                            my %seenReading;
                            $seenReading{$mapping->{reading}} = 1 if ($mapping->{reading} ne '');
                            for my $row (@{$mapping->{additionalReadings}}) {
                                my $rowError = $exact->($row, 'Weitere Datenreihe', [qw(reading unit)], []);
                                return $rowError if (defined($rowError));
                                return 'Ungueltiges weiteres Reading'
                                    if (!defined($row->{reading}) || ref($row->{reading})
                                        || ($row->{reading} ne '' && (!$isName->($row->{reading}) || $seenReading{$row->{reading}}++)));
                                return 'Ungueltige weitere Einheit'
                                    if (!defined($row->{unit}) || ref($row->{unit}) || !$units{$row->{unit}});
                            }
                        }
                    }
                }
                if (exists($widget->{hiddenMetrics})) {
                    my %seen;
                    return 'Ungueltige Auswahl der Systemwerte'
                        if (ref($widget->{hiddenMetrics}) ne 'ARRAY' || @{$widget->{hiddenMetrics}} > 21
                           || grep { !defined($_) || ref($_) || !$allowed{$_} || $seen{$_}++ } @{$widget->{hiddenMetrics}});
                }
            } elsif ($widget->{type} eq 'reading-group') {
                return 'Ungueltiges Gruppenthema' if (!defined($widget->{topic}) || ref($widget->{topic})
                    || $widget->{topic} !~ /\A(?:temperature|solar|switches|lights|fhem-group)\z/);
                return 'Ungueltige Gruppendarstellung' if (!defined($widget->{layout}) || ref($widget->{layout})
                    || $widget->{layout} !~ /\A(?:table|tiles)\z/);
                return 'Ungueltige Verlaufsauswahl' if (!$isBool->($widget->{showGraphs}));
                return 'Ungueltige Schalterauswahl' if (exists($widget->{showSwitches}) && !$isBool->($widget->{showSwitches}));
                return 'Ungueltige Raumauswahl' if (exists($widget->{showRoom}) && !$isBool->($widget->{showRoom}));
                return 'Ungueltige Reading-Namensauswahl' if (exists($widget->{showReadingNames}) && !$isBool->($widget->{showReadingNames}));
                return 'Ungueltige Nachkommastellen' if (exists($widget->{decimals})
                    && (!defined($widget->{decimals}) || ref($widget->{decimals})
                        || $scalarJson->encode($widget->{decimals}) !~ /\A[0-3]\z/));
                if ($widget->{topic} eq 'fhem-group') {
                    return 'Ungueltige FHEM-Gruppe' if (!defined($widget->{groupName}) || ref($widget->{groupName})
                        || $widget->{groupName} !~ /\A[^\x00-\x1f\x7f]{1,64}\z/);
                } elsif (exists($widget->{groupName})) {
                    return 'Ungueltige FHEM-Gruppe' if (!defined($widget->{groupName}) || ref($widget->{groupName})
                        || $widget->{groupName} ne '');
                }
                if (exists($widget->{hiddenItems})) {
                    return 'Ungueltige ausgeblendete Gruppenwerte'
                        if (ref($widget->{hiddenItems}) ne 'ARRAY' || @{$widget->{hiddenItems}} > 1000);
                    my %seen;
                    for my $item (@{$widget->{hiddenItems}}) {
                        my $itemError = $exact->($item, 'Ausblendregel', [qw(device reading)], []);
                        return $itemError if (defined($itemError));
                        return 'Ungueltige ausgeblendete Gruppe'
                            if (!$isName->($item->{device}) || !defined($item->{reading}) || ref($item->{reading})
                                || ($item->{reading} ne '' && !$isName->($item->{reading}))
                                || $seen{$item->{device} . "\0" . $item->{reading}}++);
                    }
                }
            } elsif ($widget->{type} ne 'battery-overview' && $widget->{type} ne 'fhem-clock' && $widget->{type} ne 'fhem-slideshow' && $widget->{type} ne 'fhem-table' && $widget->{type} ne 'fhem-solar-energy'
                && $widget->{type} ne 'fhem-graph'
                && $widget->{type} ne 'fhem-container'
                && $widget->{type} ne 'network-map'
                && $widget->{type} ne 'sat-receiver'
                && !($widget->{type} eq 'fhem-solarflow' && !exists($widget->{device}))) {
                return 'Ungueltiger Wert fuer device' if (!$isName->($widget->{device}));
            }

            if ($widget->{type} eq 'fhem-button' || $widget->{type} eq 'fhem-switch') {
                return 'Ungueltiger Wert fuer showLabel'
                    if (exists($widget->{showLabel}) && !$isBool->($widget->{showLabel}));
                return 'Ungueltige Beschriftung'
                    if (exists($widget->{label})
                        && (ref($widget->{label}) || !defined($widget->{label})
                            || length($widget->{label}) < 1 || length($widget->{label}) > 32
                            || $widget->{label} =~ /[\x00-\x1f\x7f]/));
            }
            if ($widget->{type} eq 'text' || $widget->{type} eq 'fhem-html' || $widget->{type} eq 'fhem-link'
                || $widget->{type} eq 'weather' || $widget->{type} eq 'system-monitor'
                || $widget->{type} eq 'battery-overview' || $widget->{type} eq 'reading-group'
                || $widget->{type} eq 'network-map' || $widget->{type} eq 'sat-receiver') {
                # keine weiteren Felder
            } elsif ($widget->{type} eq 'fhem-button') {
                return 'Ungueltiger Wert fuer command' if (!$isName->($widget->{command}));
                return 'Ungueltiges Icon'
                    if (exists($widget->{icon})
                        && (ref($widget->{icon}) || !defined($widget->{icon})
                            || $widget->{icon} !~ $FHEMCMS_ICON_NAME));
            } elsif ($widget->{type} eq 'fhem-switch') {
                return 'Ungueltige Schaltervariante'
                    if (exists($widget->{variant}) && (!defined($widget->{variant})
                        || ref($widget->{variant}) || $widget->{variant} ne 'light'));
                for my $field ('reading', 'on', 'off') {
                    return "Ungueltiger Wert fuer $field" if (!$isName->($widget->{$field}));
                }
                return 'on und off muessen verschieden sein' if ($widget->{on} eq $widget->{off});
                return 'Lichtkarte erlaubt nur on und off'
                    if (exists($widget->{variant}) && ($widget->{on} ne 'on' || $widget->{off} ne 'off'));
                for my $field ('icon', 'iconOff') {
                    return 'Ungueltiges Icon'
                        if (exists($widget->{$field})
                            && (ref($widget->{$field}) || !defined($widget->{$field})
                                || $widget->{$field} !~ $FHEMCMS_ICON_NAME));
                }
            } elsif ($widget->{type} eq 'fhem-gauge') {
                return 'Ungueltiger Wert fuer reading' if (!$isName->($widget->{reading}));
                return 'Ungueltige Gauge-Darstellung'
                    if (!defined($widget->{style}) || ref($widget->{style}) || $widget->{style} !~ /\A(?:bar|semicircle)\z/);
                for my $field (qw(min max)) {
                    return 'Ungueltiger Gauge-Bereich'
                        if (!defined($widget->{$field}) || ref($widget->{$field})
                            || $scalarJson->encode($widget->{$field}) !~ /\A-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?\z/
                            || abs($widget->{$field}) > 1000000000);
                }
                return 'Ungueltiger Gauge-Bereich' if ($widget->{min} >= $widget->{max});
                for my $field (qw(colorStart colorEnd)) {
                    return 'Ungueltige Gauge-Farbe'
                        if (!defined($widget->{$field}) || ref($widget->{$field}) || $widget->{$field} !~ /\A#[0-9a-fA-F]{6}\z/);
                }
                return 'Ungueltige Einheit'
                    if (exists($widget->{unit}) && (ref($widget->{unit}) || !defined($widget->{unit})
                        || length($widget->{unit}) < 1 || length($widget->{unit}) > 16
                        || $widget->{unit} =~ /[\x00-\x1f\x7f]/));
            } elsif ($widget->{type} eq 'fhem-value' || $widget->{type} eq 'smart-card') {
                return 'Ungueltige Smart-Card-Variante'
                    if ($widget->{type} eq 'smart-card' && (!defined($widget->{variant}) || ref($widget->{variant})
                        || $widget->{variant} !~ /\A(?:sensor|contact|battery|climate|device-status|cover)\z/));
                if ($widget->{type} eq 'smart-card' && $widget->{variant} eq 'cover') {
                    my %commands;
                    for my $field (qw(positionCommand upCommand stopCommand downCommand)) {
                        return "Ungueltiger Wert fuer $field" if (!$isName->($widget->{$field}));
                        return 'Beschattungsbefehle muessen verschieden sein' if ($commands{$widget->{$field}}++);
                    }
                }
                return 'Ungueltiger Wert fuer showStatusText'
                    if (exists($widget->{showStatusText}) && ($widget->{type} ne 'smart-card'
                        || $widget->{variant} !~ /\A(?:contact|battery|device-status)\z/
                        || !$isBool->($widget->{showStatusText})));
                return 'Ungueltiges Luftfeuchtigkeits-Reading'
                    if (exists($widget->{humidityReading}) && ($widget->{type} ne 'smart-card'
                        || $widget->{variant} ne 'climate' || !$isName->($widget->{humidityReading})
                        || $widget->{humidityReading} eq $widget->{reading}));
                for my $field ('openValue', 'closedValue') {
                    return 'Ungueltige Kontaktzuordnung'
                        if (exists($widget->{$field})
                            && ($widget->{type} ne 'smart-card' || $widget->{variant} ne 'contact'
                                || !defined($widget->{$field}) || ref($widget->{$field})
                                || length($widget->{$field}) < 1 || length($widget->{$field}) > 64
                                || $widget->{$field} =~ /[\x00-\x1f\x7f]/));
                }
                return 'Kontaktzuordnungen muessen verschieden sein'
                    if ($widget->{type} eq 'smart-card' && $widget->{variant} eq 'contact'
                        && exists($widget->{openValue}) && exists($widget->{closedValue})
                        && lc($widget->{openValue}) eq lc($widget->{closedValue}));
                return 'Diese Karte erlaubt keine Einheit'
                    if ($widget->{type} eq 'smart-card' && $widget->{variant} ne 'sensor' && exists($widget->{unit}));
                return 'Ungueltiger Wert fuer reading' if (!$isName->($widget->{reading}));
                return 'Ungueltige Einheit'
                    if (exists($widget->{unit})
                        && (ref($widget->{unit}) || !defined($widget->{unit})
                            || length($widget->{unit}) < 1 || length($widget->{unit}) > 16
                            || $widget->{unit} =~ /[\x00-\x1f\x7f]/));
                return 'Ungueltiger Wert fuer showSparkline'
                    if (exists($widget->{showSparkline})
                        && !$isBool->($widget->{showSparkline}));
                return 'Ungueltiger Wert fuer range'
                    if (exists($widget->{range})
                        && !scalar(FHEMCMS_HistoryBounds($widget->{range}, time())));
                return 'Ungueltiges Icon'
                    if (exists($widget->{icon})
                        && (ref($widget->{icon}) || !defined($widget->{icon})
                            || $widget->{icon} !~ $FHEMCMS_ICON_NAME));
            } elsif ($widget->{type} eq 'fhem-graph') {
                for my $option (['chartType', qr/\A(?:line|stack|pie)\z/],
                    ['aggregation', qr/\A(?:last|average|min|max)\z/],
                    ['granularity', qr/\A(?:auto|raw|15m|1h|1d|1w|1mo|1y)\z/]) {
                    my ($field, $pattern) = @{$option};
                    return "Ungueltiger Wert fuer $field"
                        if (!defined($widget->{$field}) || ref($widget->{$field}) || $widget->{$field} !~ $pattern);
                }
                return 'Ungueltiger Wert fuer range'
                    if (!scalar(FHEMCMS_HistoryBounds($widget->{range}, time())));
                for my $field ('axisLabelX', 'axisLabelLeft', 'axisLabelRight') {
                    return "Ungueltiger Wert fuer $field"
                        if (exists($widget->{$field}) && (!defined($widget->{$field}) || ref($widget->{$field})
                            || length($widget->{$field}) > 64 || $widget->{$field} =~ /[\x00-\x1f\x7f]/));
                }
                return 'Ungueltiger Wert fuer showGrid'
                    if (exists($widget->{showGrid}) && !$isBool->($widget->{showGrid}));
                return 'Ungueltiger Wert fuer showPieLabels'
                    if (exists($widget->{showPieLabels}) && !$isBool->($widget->{showPieLabels}));
                return 'Ungueltiger Wert fuer stackLinear'
                    if (exists($widget->{stackLinear}) && !$isBool->($widget->{stackLinear}));
                return 'Ungueltige Graph-Datenreihen'
                    if (ref($widget->{series}) ne 'ARRAY' || @{$widget->{series}} < 1 || @{$widget->{series}} > 20);
                for my $series (@{$widget->{series}}) {
                    $err = $exact->($series, 'Graph-Datenreihe', ['device', 'reading', 'source', 'label', 'color'],
                        ['axis', 'lineStyle', 'lineWidth', 'fill', 'format', 'unit']);
                    return $err if ($err);
                    return 'Ungueltiges Graph-Device oder Reading'
                        if (!$isName->($series->{device}) || !$isName->($series->{reading}));
                    return 'Ungueltige Graph-Quelle'
                        if (!defined($series->{source}) || ref($series->{source}) || $series->{source} !~ /\A(?:auto|dblog|filelog)\z/);
                    return 'Ungueltige Graph-Beschriftung'
                        if (!defined($series->{label}) || ref($series->{label}) || length($series->{label}) > 64
                            || $series->{label} =~ /[\x00-\x1f\x7f]/);
                    return 'Ungueltige Graph-Einheit'
                        if (exists($series->{unit}) && (!defined($series->{unit}) || ref($series->{unit})
                            || length($series->{unit}) < 1 || length($series->{unit}) > 16
                            || $series->{unit} =~ /[\x00-\x1f\x7f]/));
                    return 'Ungueltige Graph-Farbe'
                        if (!defined($series->{color}) || ref($series->{color}) || $series->{color} !~ /\A#[0-9a-fA-F]{6}\z/);
                    return 'Ungueltige Graph-Achse'
                        if (exists($series->{axis}) && (!defined($series->{axis}) || ref($series->{axis})
                            || $series->{axis} !~ /\A(?:left|right)\z/));
                    return 'Ungueltiger Linientyp'
                        if (exists($series->{lineStyle}) && (!defined($series->{lineStyle}) || ref($series->{lineStyle})
                            || $series->{lineStyle} !~ /\A(?:solid|dashed|dotted|points)\z/));
                    return 'Ungueltige Linienstaerke'
                        if (exists($series->{lineWidth}) && !$isInt->($series->{lineWidth}, 1, 10));
                    return 'Ungueltige Linienfuellung'
                        if (exists($series->{fill}) && !$isBool->($series->{fill}));
                    return 'Ungueltiges Graph-Format'
                        if (exists($series->{format}) && (!defined($series->{format}) || ref($series->{format})
                            || $series->{format} !~ /\A(?:|int|round\([0-6]\))\z/));
                }
            } elsif ($widget->{type} eq 'fhem-chart') {
                for my $field ('device', 'reading') {
                    return "Ungueltiger Wert fuer $field" if (!$isName->($widget->{$field}));
                }
                return 'Ungueltige Einheit'
                    if (exists($widget->{unit})
                        && (ref($widget->{unit}) || !defined($widget->{unit})
                            || length($widget->{unit}) < 1 || length($widget->{unit}) > 16
                            || $widget->{unit} =~ /[\x00-\x1f\x7f]/));
                for my $option (['range', qr/\A(?:24h|7d|30d|365d)\z/], ['granularity', qr/\A(?:auto|raw|15m|1h|1d)\z/],
                    ['source', qr/\A(?:auto|dblog|filelog)\z/]) {
                    my ($field, $pattern) = @{$option};
                    return "Ungueltiger Wert fuer $field"
                        if (exists($widget->{$field})
                            && (ref($widget->{$field}) || !defined($widget->{$field}) || $widget->{$field} !~ $pattern));
                }
            } elsif ($widget->{type} eq 'fhem-calllist') {
                return 'Ungueltige Anzahl Anrufe' if (!$isInt->($widget->{limit}, 1, 20));
                return 'columns muss eine nichtleere Liste sein'
                    if (ref($widget->{columns}) ne 'ARRAY' || @{$widget->{columns}} < 1 || @{$widget->{columns}} > 9);
                my %seenColumn;
                for my $column (@{$widget->{columns}}) {
                    return 'Ungueltige Anruflisten-Spalte'
                        if (ref($column) || !defined($column)
                            || $column !~ /\A(?:state|party|timestamp|duration|name|number|internal|external|connection)\z/);
                    return 'Doppelte Anruflisten-Spalte' if ($seenColumn{$column}++);
                }
            } elsif ($widget->{type} eq 'fhem-volvoconnect') {
                if (exists($widget->{hiddenReadings})) {
                    return 'Ungueltige VolvoConnect-Readings in hiddenReadings'
                        if (ref($widget->{hiddenReadings}) ne 'ARRAY' || @{$widget->{hiddenReadings}} > 1000);
                    my %seenReading;
                    for my $reading (@{$widget->{hiddenReadings}}) {
                        return 'Ungueltiges VolvoConnect-Reading in hiddenReadings'
                            if (!$isName->($reading)
                                || ($reading ne 'lastUpdate' && $reading ne 'state' && $reading !~ /\A(?:state|statistics|vehicle|location|warnings|doors|windows|engineDiagnostics|capabilities|brakes|workshopDiagnostics|commandAccessibility|commands|tyres)_.+\z/)
                                || $seenReading{$reading}++);
                    }
                }
                if (exists($widget->{cardGrid})) {
                    my $grid = $widget->{cardGrid};
                    return 'Ungueltiges VolvoConnect-Kartenraster'
                        if (ref($grid) ne 'HASH' || join(',', sort keys %{$grid}) ne 'columns,rowHeight'
                            || ref($grid->{columns}) || !defined($grid->{columns})
                            || $grid->{columns} !~ /\A(?:12|24|48|96|192)\z/
                            || ref($grid->{rowHeight}) || !defined($grid->{rowHeight})
                            || $grid->{rowHeight} !~ /\A[0-9]+(?:\.[0-9]+)?\z/
                            || $grid->{rowHeight} <= 0 || $grid->{rowHeight} > 2000);
                }
                if (exists($widget->{cardSizes})) {
                    my $sizes = $widget->{cardSizes};
                    my $grid = $widget->{cardGrid};
                    return 'Ungueltige VolvoConnect-Kachelgroessen'
                        if (ref($sizes) ne 'HASH' || keys(%{$sizes}) > 15);
                    for my $group (keys %{$sizes}) {
                        my $size = $sizes->{$group};
                        return 'Ungueltige VolvoConnect-Kachelgroesse'
                            if ($group !~ /\A(?:state|statistics|vehicle|location|warnings|doors|windows|engineDiagnostics|capabilities|brakes|workshopDiagnostics|commandAccessibility|commands|tyres|gallery)\z/
                                || ref($size) ne 'HASH' || join(',', sort keys %{$size}) ne 'h,w'
                                || ref($size->{w}) || !defined($size->{w}) || $size->{w} !~ /\A[0-9]+\z/
                                || $size->{w} < ($grid ? 1 : 3) || $size->{w} > ($grid ? $grid->{columns} : 12)
                                || ref($size->{h}) || !defined($size->{h}) || $size->{h} !~ /\A[0-9]+\z/
                                || $size->{h} < ($grid ? 1 : 6) || $size->{h} > ($grid ? 1000 : 64));
                    }
                }
                if (exists($widget->{cardPositions})) {
                    my $positions = $widget->{cardPositions};
                    return 'Ungueltige VolvoConnect-Kartenpositionen'
                        if (ref($positions) ne 'HASH' || keys(%{$positions}) > 15
                            || ref($widget->{cardGrid}) ne 'HASH' || ref($widget->{cardSizes}) ne 'HASH');
                    my @placed;
                    for my $group (keys %{$positions}) {
                        my $position = $positions->{$group};
                        my $size = $widget->{cardSizes}{$group};
                        return 'Ungueltige VolvoConnect-Kartenposition'
                            if (ref($size) ne 'HASH' || ref($position) ne 'HASH'
                                || join(',', sort keys %{$position}) ne 'x,y'
                                || ref($position->{x}) || !defined($position->{x}) || $position->{x} !~ /\A[0-9]+\z/
                                || ref($position->{y}) || !defined($position->{y}) || $position->{y} !~ /\A[0-9]+\z/
                                || $position->{x} + $size->{w} > $widget->{cardGrid}{columns}
                                || $position->{y} + $size->{h} > 1000);
                        my $box = {%{$position}, %{$size}};
                        for my $other (@placed) {
                            return 'Ueberlappende VolvoConnect-Kartenpositionen'
                                if ($box->{x} < $other->{x} + $other->{w} && $box->{x} + $box->{w} > $other->{x}
                                    && $box->{y} < $other->{y} + $other->{h} && $box->{y} + $box->{h} > $other->{y});
                        }
                        push @placed, $box;
                    }
                }
                return 'Ungueltiger Wert fuer showGallery'
                    if (exists($widget->{showGallery}) && !$isBool->($widget->{showGallery}));
                return 'Ungueltiger Wert fuer showDetails'
                    if (exists($widget->{showDetails}) && !$isBool->($widget->{showDetails}));
                for my $field ('groupOrder', 'hiddenGroups') {
                    next if (!exists($widget->{$field}));
                    return "Ungueltige VolvoConnect-Gruppen in $field"
                        if (ref($widget->{$field}) ne 'ARRAY' || @{$widget->{$field}} > ($field eq 'groupOrder' ? 15 : 14));
                    my %seenGroup;
                    for my $group (@{$widget->{$field}}) {
                        return "Ungueltige VolvoConnect-Gruppe in $field"
                            if (ref($group) || !defined($group)
                                || ($group !~ /\A(?:state|capabilities|warnings|brakes|doors|windows|engineDiagnostics|workshopDiagnostics|commandAccessibility|commands|statistics|tyres|vehicle|location)\z/
                                    && !($field eq 'groupOrder' && $group eq 'gallery')));
                        return "Doppelte VolvoConnect-Gruppe in $field" if ($seenGroup{$group}++);
                    }
                }
            } elsif ($widget->{type} eq 'fhem-slider') {
                for my $field ('command', 'reading') {
                    return "Ungueltiger Wert fuer $field" if (!$isName->($widget->{$field}));
                }
                if (exists($widget->{range})) {
                    my $range = $widget->{range};
                    $err = $exact->($range, 'Slider-Bereich', [qw(min max step)], []);
                    return $err if ($err);
                    for my $field (qw(min max step)) {
                        return 'Ungueltiger Slider-Bereich'
                            if (!defined($range->{$field}) || ref($range->{$field})
                                || $scalarJson->encode($range->{$field}) !~ /\A-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?\z/
                                || abs($range->{$field}) > 1000000000);
                    }
                    return 'Ungueltiger Slider-Bereich'
                        if ($range->{step} <= 0 || $range->{max} <= $range->{min}
                            || ($range->{max} - $range->{min}) / $range->{step} > 10000);
                }
            } elsif ($widget->{type} eq 'fhem-light') {
                for my $field ('reading', 'on', 'off') {
                    return "Ungueltiger Wert fuer $field" if (!$isName->($widget->{$field}));
                }
                for my $field ('onValue', 'offValue') {
                    return "Ungueltiger Wert fuer $field"
                        if (ref($widget->{$field}) || !defined($widget->{$field})
                            || length($widget->{$field}) < 1 || length($widget->{$field}) > 64
                            || $widget->{$field} =~ /[\x00-\x1f\x7f]/);
                }
                my ($onValue, $offValue) = @{$widget}{qw(onValue offValue)};
                $onValue =~ s/\A\s+|\s+\z//g;
                $offValue =~ s/\A\s+|\s+\z//g;
                return 'Ein- und Aus-Readingwerte muessen verschieden sein'
                    if ($onValue eq '' || $offValue eq '' || $onValue eq $offValue);
                my $controls = $widget->{controls};
                return 'Ungueltige Lichtsteuerungen' if (ref($controls) ne 'HASH');
                for my $feature (keys %{$controls}) {
                    return 'Ungueltige Lichtsteuerung'
                        if ($feature !~ /\A(?:brightness|rgb|colorTemp|preset)\z/);
                    $err = $exact->($controls->{$feature}, "Lichtsteuerung $feature", ['reading', 'command'], []);
                    return $err if ($err);
                    for my $field (qw(reading command)) {
                        return "Ungueltiger Wert fuer controls.$feature.$field"
                            if (!$isName->($controls->{$feature}{$field}));
                    }
                }
                if (exists $widget->{presets}) {
                    return 'Ungueltige Lichtpresets' if (ref($widget->{presets}) ne 'ARRAY');
                    return 'Zu viele Lichtpresets' if (@{$widget->{presets}} > 32);
                    my %presetIds;
                    for my $preset (@{$widget->{presets}}) {
                        return 'Ungueltiges Lichtpreset' if (ref($preset) ne 'HASH');
                        return 'Ungueltige Lichtpreset-ID' if (!$isName->($preset->{id}));
                        return 'Doppelte Lichtpreset-ID' if ($presetIds{$preset->{id}}++);
                        for my $key (keys %{$preset}) {
                            return 'Unbekanntes Lichtpreset-Feld'
                                if ($key !~ /\A(?:id|label|icon|on|brightness|rgb|colorTemp)\z/);
                        }
                        return 'Ungueltiger Lichtpreset-Titel'
                            if (!defined($preset->{label}) || ref($preset->{label})
                                || length($preset->{label}) < 1 || length($preset->{label}) > 64
                                || $preset->{label} =~ /[\x00-\x1f\x7f]/);
                        return 'Ungueltige Lichtpreset-Farbe'
                            if (exists $preset->{rgb} && (ref($preset->{rgb})
                                || $preset->{rgb} !~ /\A#?[0-9A-Fa-f]{6}\z/));
                        for my $field ('brightness', 'colorTemp') {
                            if (exists $preset->{$field}) {
                                return "Ungueltiger Lichtpreset-Wert fuer $field"
                                    if (ref($preset->{$field}) || $preset->{$field} !~ /\A(?:\d+(?:\.\d*)?|\.\d+)\z/
                                        || $preset->{$field} < 0);
                            }
                        }
                        if (exists $preset->{on}) {
                            my $onRef = ref($preset->{on});
                            return 'Ungueltiger Lichtpreset-Status'
                                if ($onRef ne 'JSON::PP::Boolean' && $onRef ne '');
                        }
                        if (exists $preset->{icon}) {
                            return 'Ungueltiges Lichtpreset-Icon'
                                if (ref($preset->{icon}) || $preset->{icon} !~ /\A[A-Za-z0-9_.-]{1,64}\z/);
                        }
                    }
                }
            } elsif ($widget->{type} eq 'fhem-select') {
                for my $field ('command', 'reading') {
                    return "Ungueltiger Wert fuer $field" if (!$isName->($widget->{$field}));
                }
                return 'Ungueltige Auswahl-Darstellung'
                    if (ref($widget->{mode}) || !defined($widget->{mode})
                        || $widget->{mode} !~ /\A(?:dropdown|buttons)\z/);
                if (exists($widget->{labels})) {
                    my $labels = $widget->{labels};
                    return 'labels muss ein Objekt mit hoechstens 32 Eintraegen sein'
                        if (ref($labels) ne 'HASH' || keys(%{$labels}) > 32);
                    for my $value (keys %{$labels}) {
                        my $label = $labels->{$value};
                        return 'Ungueltiger technischer Auswahlwert'
                            if ($value !~ /\A[A-Za-z0-9_.+-]{1,32}\z/ || $value eq '.' || $value eq '..');
                        return 'Ungueltiger Anzeigename'
                            if (ref($label) || !defined($label) || length($label) < 1 || length($label) > 64
                                || $label =~ /[\x00-\x1f\x7f]/);
                    }
                }
            } elsif ($widget->{type} eq 'fhem-clock') {
                return 'Ungueltige Uhr-Darstellung'
                    if (ref($widget->{style}) || !defined($widget->{style})
                        || $widget->{style} !~ /\A(?:digital|date|analog)\z/);
                for my $field ('showSeconds', 'showDate', 'showWeekday') {
                    return "Ungueltiger Wert fuer $field" if (!$isBool->($widget->{$field}));
                }
            } elsif ($widget->{type} eq 'fhem-slideshow') {
                $err = FHEMCMS_ValidateSlideshowSource($widget->{source});
                return $err if (defined($err));
                for my $spec (['fit', qr/\A(?:cover|contain)\z/],
                    ['background', qr/\A(?:transparent|#[0-9a-fA-F]{6})\z/],
                    ['transition', qr/\A(?:fade|slide|none)\z/]) {
                    my ($field, $pattern) = @{$spec};
                    return "Ungueltiger Slideshow-Wert fuer $field"
                        if (!defined($widget->{$field}) || ref($widget->{$field})
                            || $scalarJson->encode($widget->{$field}) !~ /\A"/
                            || $widget->{$field} !~ $pattern);
                }
                for my $field ('autoplay', 'arrows', 'dots') {
                    return "Ungueltiger Slideshow-Wert fuer $field" if (!$isBool->($widget->{$field}));
                }
                return 'Ungueltiges Slideshow-Intervall'
                    if (!$isPixelInt->($widget->{interval}, 1, 3600));
            } elsif ($widget->{type} eq 'fhem-solar-energy') {
                return 'Ungueltige Darstellungsvariante'
                    if (exists($widget->{layoutVariant}) && (!defined($widget->{layoutVariant}) || ref($widget->{layoutVariant})
                        || $widget->{layoutVariant} !~ /\A(?:classic|solarflow|luminous_core|cockpit_gauges|classic_hub|busbar_inverter)\z/));
                return 'Ungueltiges Reading-Format'
                    if (exists($widget->{readingFormat}) && (!defined($widget->{readingFormat}) || ref($widget->{readingFormat})
                        || $widget->{readingFormat} ne 'solarflow'));
                return 'Ungueltige Freigabe fuer Darstellungswechsel'
                    if (exists($widget->{liveVariantSwitch}) && !$isBool->($widget->{liveVariantSwitch}));
                return 'Ungueltige Quelle fuer Hausverbrauch'
                    if (exists($widget->{homeMode}) && (!defined($widget->{homeMode}) || ref($widget->{homeMode})
                        || $widget->{homeMode} !~ /\A(?:reading|balance)\z/));
                return 'Ungueltige Autarkieeinstellung'
                    if (exists($widget->{showAutarky}) && !$isBool->($widget->{showAutarky}));
                return 'Ungueltige Einstellung fuer PV-Unterknoten'
                    if (exists($widget->{pvExpanded}) && !$isBool->($widget->{pvExpanded}));
                return 'Ungueltige Einstellung fuer Verbraucher-Unterknoten'
                    if (exists($widget->{consumersExpanded}) && !$isBool->($widget->{consumersExpanded}));
                return 'Ungueltige Animationseinstellung'
                    if (exists($widget->{animationEnabled}) && !$isBool->($widget->{animationEnabled}));
                return 'Ungueltige maximale Speicherleistung'
                    if (exists($widget->{batteryMaxW}) && !$isPixelInt->($widget->{batteryMaxW}, 1, 999999));
                return 'Ungueltiger Name der ersten PV-Anlage'
                    if (exists($widget->{pvLabel}) && (!defined($widget->{pvLabel}) || ref($widget->{pvLabel})
                        || $widget->{pvLabel} !~ /\S/ || length($widget->{pvLabel}) > 64
                        || $widget->{pvLabel} =~ /[\x00-\x1f\x7f]/));
                return 'Ungueltige PV-Nennleistung'
                    if (exists($widget->{pvPeakW}) && !$isPixelInt->($widget->{pvPeakW}, 1, 999999));
                my %seenSource;
                my $checkSources = sub {
                    my ($sources, $required, $optional) = @_;
                    my $sourceError = $exact->($sources, 'readings', $required, $optional);
                    return $sourceError if ($sourceError);
                    for my $field (sort keys %{$sources}) {
                        my $source = $sources->{$field};
                        $sourceError = $exact->($source, "readings.$field", ['device', 'reading']);
                        return $sourceError if ($sourceError);
                        return "Ungueltige Quelle readings.$field"
                            if (!$isName->($source->{device}) || !$isName->($source->{reading}));
                        $seenSource{$source->{device}} = 1;
                    }
                    return;
                };
                $err = $checkSources->($widget->{readings}, ['pv'],
                    ['home', 'grid', 'battery', 'gridImport', 'gridExport', 'batteryCharge', 'batteryDischarge',
                        'soc', 'status', 'hour', 'day', 'month', 'year', 'total']);
                return $err if ($err);
                for my $mode (['gridMode', 'gridImport', 'gridExport'],
                    ['batteryMode', 'batteryCharge', 'batteryDischarge']) {
                    my ($field, $first, $second) = @{$mode};
                    next if (!exists($widget->{$field}));
                    return "Ungueltiger Messmodus fuer $field"
                        if (!defined($widget->{$field}) || ref($widget->{$field})
                            || $widget->{$field} !~ /\A(?:signed|split)\z/);
                    return "Getrennte Readings fuer $field erforderlich"
                        if ($widget->{$field} eq 'split'
                            && (!exists($widget->{readings}{$first}) || !exists($widget->{readings}{$second})));
                }
                if (exists($widget->{history})) {
                    $err = $exact->($widget->{history}, 'Solar-Historie', ['enabled'],
                        ['kpis', 'series', 'range', 'granularity']);
                    return $err if ($err);
                    return 'Ungueltige Historie-Aktivierung'
                        if (!$isBool->($widget->{history}{enabled}));
                    if (exists($widget->{history}{range})) {
                        return 'Ungueltiger Historie-Zeitraum'
                            if (!defined($widget->{history}{range}) || ref($widget->{history}{range})
                                || $widget->{history}{range} !~ /\A(?:24h|7d|30d|365d)\z/);
                    }
                    if (exists($widget->{history}{granularity})) {
                        return 'Ungueltige Historie-Aggregation'
                            if (!defined($widget->{history}{granularity}) || ref($widget->{history}{granularity})
                                || $widget->{history}{granularity} !~ /\A(?:auto|raw|15m|1h|1d)\z/);
                    }
                    if (exists($widget->{history}{kpis})) {
                        my %kpiFields = map { $_ => 1 } qw(pv_day grid_in_day grid_out_day autarky_day);
                        $err = $exact->($widget->{history}{kpis}, 'Historie-KPIs', [], [keys %kpiFields]);
                        return $err if ($err);
                        for my $key (keys %{$widget->{history}{kpis}}) {
                            $err = $exact->($widget->{history}{kpis}{$key}, "Historie-KPI $key", ['device', 'reading']);
                            return $err if ($err);
                            return "Ungueltige Historie-KPI-Quelle $key"
                                if (!$isName->($widget->{history}{kpis}{$key}{device})
                                    || !$isName->($widget->{history}{kpis}{$key}{reading}));
                            $seenSource{$widget->{history}{kpis}{$key}{device}} = 1;
                        }
                    }
                    if (exists($widget->{history}{series})) {
                        return 'Hoechstens 12 Historie-Serien erlaubt'
                            if (ref($widget->{history}{series}) ne 'ARRAY'
                                || @{$widget->{history}{series}} > 12);
                        for my $series (@{$widget->{history}{series}}) {
                            $err = $exact->($series, 'Historie-Serie', ['label', 'source', 'color'],
                                ['unit', 'sourceMode']);
                            return $err if ($err);
                            return 'Ungueltige Historie-Serienbezeichnung'
                                if (!defined($series->{label}) || ref($series->{label}) || $series->{label} !~ /\S/
                                    || length($series->{label}) > 64 || $series->{label} =~ /[\x00-\x1f\x7f]/);
                            return 'Ungueltige Historie-Serienfarbe'
                                if (!defined($series->{color}) || ref($series->{color})
                                    || $series->{color} !~ /\A#[0-9a-fA-F]{6}\z/);
                            if (exists($series->{unit})) {
                                return 'Ungueltige Historie-Einheit'
                                    if (!defined($series->{unit}) || ref($series->{unit})
                                        || length($series->{unit}) > 16);
                            }
                            if (exists($series->{sourceMode})) {
                                return 'Ungueltige Historie-Quelle'
                                    if (!defined($series->{sourceMode}) || ref($series->{sourceMode})
                                        || $series->{sourceMode} !~ /\A(?:auto|dblog|filelog)\z/);
                            }
                            $err = $exact->($series->{source}, 'Historie-Serie-Quelle', ['device', 'reading']);
                            return $err if ($err);
                            return 'Ungueltige Historie-Serie-Quelle'
                                if (!$isName->($series->{source}{device})
                                    || !$isName->($series->{source}{reading}));
                            $seenSource{$series->{source}{device}} = 1;
                        }
                    }
                }
                return 'sections muss eine Liste mit hoechstens 8 Ertragskarten sein'
                    if (ref($widget->{sections}) ne 'ARRAY' || @{$widget->{sections}} > 8);
                for my $section (@{$widget->{sections}}) {
                    $err = $exact->($section, 'Ertragskarte', ['label', 'readings']);
                    return $err if ($err);
                    return 'Ungueltiger Name der Ertragskarte'
                        if (!defined($section->{label}) || ref($section->{label})
                            || $section->{label} !~ /\S/ || length($section->{label}) > 64
                            || $section->{label} =~ /[\x00-\x1f\x7f]/);
                    $err = $checkSources->($section->{readings}, [], ['total', 'hour', 'day', 'month', 'previousMonth', 'year']);
                    return $err if ($err);
                    return 'Ertragskarte benoetigt mindestens ein Reading' if (!keys %{$section->{readings}});
                }
                if (exists($widget->{pvSources})) {
                    return 'Hoechstens 19 zusaetzliche PV-Quellen erlaubt'
                        if (ref($widget->{pvSources}) ne 'ARRAY' || @{$widget->{pvSources}} > 19);
                    for my $entry (@{$widget->{pvSources}}) {
                        $err = $exact->($entry, 'PV-Quelle', ['label', 'source', 'unit'], ['peakW']);
                        return $err if ($err);
                        return 'Ungueltiger Name der PV-Quelle'
                            if (!defined($entry->{label}) || ref($entry->{label}) || $entry->{label} !~ /\S/
                                || length($entry->{label}) > 64 || $entry->{label} =~ /[\x00-\x1f\x7f]/);
                        return 'Ungueltige Einheit der PV-Quelle'
                            if (!defined($entry->{unit}) || ref($entry->{unit}) || $entry->{unit} !~ /\A(?:W|kW|auto)\z/);
                        return 'Ungueltige PV-Nennleistung'
                            if (exists($entry->{peakW}) && !$isPixelInt->($entry->{peakW}, 1, 999999));
                        $err = $checkSources->({pv => $entry->{source}}, ['pv'], []);
                        return $err if ($err);
                    }
                }
                if (exists($widget->{consumers})) {
                    return 'Hoechstens 20 Verbraucher erlaubt'
                        if (ref($widget->{consumers}) ne 'ARRAY' || @{$widget->{consumers}} > 20);
                    for my $entry (@{$widget->{consumers}}) {
                        my $switched = ref($entry) eq 'HASH' && defined($entry->{sourceType})
                            && !ref($entry->{sourceType}) && $entry->{sourceType} eq 'switch';
                        $err = $exact->($entry, 'Verbraucher', $switched
                            ? ['label', 'source', 'sourceType', 'ratedPower', 'onValue', 'offValue', 'includedInMain']
                            : ['label', 'source', 'unit', 'includedInMain']);
                        return $err if ($err);
                        return 'Ungueltiger Name des Verbrauchers'
                            if (!defined($entry->{label}) || ref($entry->{label}) || $entry->{label} !~ /\S/
                                || length($entry->{label}) > 64 || $entry->{label} =~ /[\x00-\x1f\x7f]/);
                        if ($switched) {
                            return 'Ungueltige feste Leistung des Verbrauchers'
                                if (!$isPixelInt->($entry->{ratedPower}, 1, 999999));
                            for my $field ('onValue', 'offValue') {
                                my $value = $entry->{$field};
                                return "Ungueltiger Schaltwert fuer $field"
                                    if (!defined($value) || ref($value) || $scalarJson->encode($value) !~ /\A"/
                                        || $value !~ /\S/ || length($value) > 64
                                        || $value =~ /[\x00-\x1f\x7f]/ || $value =~ /\A\s|\s\z/);
                            }
                            return 'Ein- und Aus-Wert muessen verschieden sein'
                                if (lc($entry->{onValue}) eq lc($entry->{offValue}));
                        } else {
                            return 'Ungueltige Einheit des Verbrauchers'
                                if (!defined($entry->{unit}) || ref($entry->{unit}) || $entry->{unit} !~ /\A(?:W|kW|auto)\z/);
                        }
                        return 'Ungueltige Zuordnung des Verbrauchers' if (!$isBool->($entry->{includedInMain}));
                        $err = $checkSources->({home => $entry->{source}}, ['home'], []);
                        return $err if ($err);
                    }
                }
                return 'Zu viele Devices (hoechstens 20)' if (keys(%seenSource) > 20);
                for my $spec (['powerUnit', qr/\A(?:W|kW|auto)\z/], ['energyUnit', qr/\A(?:Wh|kWh|MWh)\z/]) {
                    my ($field, $pattern) = @{$spec};
                    return "Ungueltiger Wert fuer $field"
                        if (exists($widget->{$field}) && (!defined($widget->{$field}) || ref($widget->{$field})
                            || $widget->{$field} !~ $pattern));
                }
                return 'Ungueltiger Schwellwert'
                    if (exists($widget->{threshold}) && !$isInt->($widget->{threshold}, 0, 1000));
                return 'Ungueltiger Wert fuer deriveHome'
                    if (exists($widget->{deriveHome}) && !$isBool->($widget->{deriveHome}));
            } elsif ($widget->{type} eq 'fhem-solarflow') {
                $err = $exact->($widget->{readings}, 'readings', ['pv'], ['home', 'grid', 'battery', 'soc']);
                return $err if ($err);
                my %seenSource;
                for my $field (sort keys %{$widget->{readings}}) {
                    my $source = $widget->{readings}{$field};
                    if (exists($widget->{device})) {
                        return "Ungueltiger Wert fuer readings.$field" if (!$isName->($source));
                        next;
                    }
                    $err = $exact->($source, "readings.$field", ['device', 'reading']);
                    return $err if ($err);
                    return "Ungueltiger Wert fuer readings.$field.device" if (!$isName->($source->{device}));
                    return "Ungueltiger Wert fuer readings.$field.reading" if (!$isName->($source->{reading}));
                    $seenSource{$source->{device}} = 1;
                }
                return 'Zu viele Devices (hoechstens 5)' if (keys(%seenSource) > 5);
                return 'Ungueltige Einheit'
                    if (exists($widget->{unit})
                        && (ref($widget->{unit}) || !defined($widget->{unit}) || $widget->{unit} !~ /\A(?:W|kW)\z/));
                for my $field ('invertGrid', 'invertBattery') {
                    return "Ungueltiger Wert fuer $field" if (exists($widget->{$field}) && !$isBool->($widget->{$field}));
                }
                return 'Ungueltiger Wert fuer deriveHome'
                    if (exists($widget->{deriveHome}) && !$isBool->($widget->{deriveHome}));
                return 'Ungueltiger Schwellwert'
                    if (exists($widget->{threshold}) && !$isInt->($widget->{threshold}, 0, 1000));
            } elsif ($widget->{type} eq 'fhem-icon') {
                return 'Ungueltiger Wert fuer reading' if (!$isName->($widget->{reading}));
                my $states = $widget->{states};
                return 'states muss eine Liste mit 1 bis 20 Eintraegen sein'
                    if (ref($states) ne 'ARRAY' || @{$states} < 1 || @{$states} > 20);
                my %seenValue;
                for my $state (@{$states}) {
                    $err = $exact->($state, 'Status-Zuordnung', ['value', 'icon', 'color']);
                    return $err if ($err);
                    return 'Ungueltiger Wert fuer states.value'
                        if (ref($state->{value}) || !defined($state->{value})
                            || length($state->{value}) < 1 || length($state->{value}) > 64
                            || $state->{value} =~ /[\x00-\x1f\x7f]/);
                    return 'Doppelter Wert in states' if ($seenValue{$state->{value}}++);
                    return 'Ungueltiges Icon'
                        if (ref($state->{icon}) || !defined($state->{icon})
                            || $state->{icon} !~ $FHEMCMS_ICON_NAME);
                    return 'Ungueltige Farbe'
                        if (ref($state->{color}) || !defined($state->{color})
                            || $state->{color} !~ /\A#[0-9a-fA-F]{6}\z/);
                }
            } elsif ($widget->{type} eq 'fhem-table') {
                return 'Ungueltiger Wert fuer sum'
                    if (exists($widget->{sum}) && !$isBool->($widget->{sum}));
                for my $flag ('hideHeader', 'hideValueLabel', 'hideSumLabel') {
                    return "Ungueltiger Wert fuer $flag" if (exists($widget->{$flag}) && !$isBool->($widget->{$flag}));
                }
                return 'Ungueltige Wertespalten-Beschriftung'
                    if (exists($widget->{valueLabel})
                        && (ref($widget->{valueLabel}) || !defined($widget->{valueLabel})
                            || length($widget->{valueLabel}) < 1 || length($widget->{valueLabel}) > 32
                            || $widget->{valueLabel} =~ /[\x00-\x1f\x7f]/));
                return 'Ungueltige Summen-Einheit'
                    if (exists($widget->{sumUnit})
                        && (ref($widget->{sumUnit}) || !defined($widget->{sumUnit})
                            || length($widget->{sumUnit}) > 16 || $widget->{sumUnit} =~ /[\x00-\x1f\x7f]/));
                return 'Ungueltige Summen-Beschriftung'
                    if (exists($widget->{sumLabel})
                        && (ref($widget->{sumLabel}) || !defined($widget->{sumLabel})
                            || length($widget->{sumLabel}) < 1 || length($widget->{sumLabel}) > 32
                            || $widget->{sumLabel} =~ /[\x00-\x1f\x7f]/));
                return 'Ungueltige Tabellen-Bezeichnung'
                    if (exists($widget->{deviceLabel})
                        && (ref($widget->{deviceLabel}) || !defined($widget->{deviceLabel})
                            || length($widget->{deviceLabel}) < 1 || length($widget->{deviceLabel}) > 32
                            || $widget->{deviceLabel} =~ /[\x00-\x1f\x7f]/));
                my $rows = $widget->{rows};
                return 'rows muss eine Liste mit 1 bis 40 Eintraegen sein'
                    if (ref($rows) ne 'ARRAY' || @{$rows} < 1 || @{$rows} > 40);
                my %seenReading;
                for my $row (@{$rows}) {
                    $err = $exact->($row, 'Tabellenzeile', ['device', 'reading'], ['unit', 'label']);
                    return $err if ($err);
                    return 'Ungueltiger Wert fuer rows.device' if (!$isName->($row->{device}));
                    return 'Ungueltiger Wert fuer rows.reading' if (!$isName->($row->{reading}));
                    return 'Ungueltiger Bezeichner in rows'
                        if (exists($row->{label})
                            && (ref($row->{label}) || !defined($row->{label})
                                || length($row->{label}) < 1 || length($row->{label}) > 32
                                || $row->{label} =~ /[\x00-\x1f\x7f]/));
                    return 'Ungueltige Einheit in rows'
                        if (exists($row->{unit})
                            && (ref($row->{unit}) || !defined($row->{unit})
                                || length($row->{unit}) < 1 || length($row->{unit}) > 16
                                || $row->{unit} =~ /[\x00-\x1f\x7f]/));
                    my $key = $row->{device} . "\0" . $row->{reading};
                    return 'Doppelte Device/Reading-Kombination in rows' if ($seenReading{$key}++);
                }
            } elsif ($widget->{type} eq 'fhem-container') {
                # Containers have no device-reading configuration.
            } else {
                return 'Ungueltiger Widget-Titel'
                    if (exists($widget->{title})
                        && (ref($widget->{title}) || !defined($widget->{title})
                            || length($widget->{title}) > 64 || $widget->{title} =~ /[\x00-\x1f\x7f]/));
                return 'Ungueltiger Solltemperatur-Befehl'
                    if (exists($widget->{targetCommand}) && !$isName->($widget->{targetCommand}));
                return 'Ungueltiges Solltemperatur-Device'
                    if (exists($widget->{targetDevice}) && !$isName->($widget->{targetDevice}));
                return 'Ungueltiges Betriebsart-Device'
                    if (exists($widget->{modeDevice}) && !$isName->($widget->{modeDevice}));
                return 'Ungueltiger Betriebsart-Befehl'
                    if (exists($widget->{modeCommand}) && !$isName->($widget->{modeCommand}));
                if (exists($widget->{targetRange})) {
                    my $range = $widget->{targetRange};
                    $err = $exact->($range, 'Solltemperaturbereich', [qw(min max step)], []);
                    return $err if ($err);
                    for my $field (qw(min max step)) {
                        return 'Ungueltiger Solltemperaturbereich'
                            if (!defined($range->{$field}) || ref($range->{$field})
                                || $scalarJson->encode($range->{$field}) !~ /\A-?(?:0|[1-9][0-9]*)(?:\.[0-9])?\z/
                                || abs($range->{$field}) > 999);
                    }
                    return 'Ungueltiger Solltemperaturbereich'
                        if ($range->{step} <= 0 || $range->{max} <= $range->{min}
                            || ($range->{max} - $range->{min}) / $range->{step} > 10000);
                }
                my @valve_fields = map { $_ == 1 ? 'valve' : "valve$_" } (1 .. 20);
                $err = $exact->($widget->{readings}, 'readings', ['actual', 'target'],
                    [@valve_fields, 'mode', 'battery', 'humidity']);
                return $err if ($err);
                for my $field (keys %{$widget->{readings}}) {
                    return "Ungueltiger Wert fuer readings.$field"
                        if (!$isName->($widget->{readings}{$field}));
                }
                if (exists($widget->{readingDevices})) {
                    $err = $exact->($widget->{readingDevices}, 'readingDevices', [],
                        ['actual', 'target', @valve_fields, 'mode', 'battery', 'humidity']);
                    return $err if ($err);
                    for my $field (keys %{$widget->{readingDevices}}) {
                        return "Ungueltiger Wert fuer readingDevices.$field"
                            if (!exists($widget->{readings}{$field}) || !$isName->($widget->{readingDevices}{$field}));
                    }
                }
                if (exists($widget->{valveLabels})) {
                    $err = $exact->($widget->{valveLabels}, 'valveLabels', [], \@valve_fields);
                    return $err if ($err);
                    for my $field (keys %{$widget->{valveLabels}}) {
                        my $label = $widget->{valveLabels}{$field};
                        return "Ungueltige Ventilbeschriftung fuer $field"
                            if (!exists($widget->{readings}{$field}) || !defined($label) || ref($label)
                                || length($label) < 1 || length($label) > 64 || $label =~ /[\x00-\x1f\x7f]/);
                    }
                }
                if (exists($widget->{valveOrder})) {
                    my $order = $widget->{valveOrder};
                    return 'Ungueltige Ventilreihenfolge' if (ref($order) ne 'ARRAY' || @{$order} > @valve_fields);
                    my %allowed = map { $_ => 1 } @valve_fields;
                    my %seen;
                    for my $field (@{$order}) {
                        return 'Ungueltige Ventilreihenfolge' if (!defined($field) || ref($field)
                            || !$allowed{$field} || !exists($widget->{readings}{$field}) || $seen{$field}++);
                    }
                    return 'Unvollstaendige Ventilreihenfolge'
                        if (scalar(@{$order}) != scalar(grep { exists($widget->{readings}{$_}) } @valve_fields));
                }
            }

            if (exists($widget->{showOnPin})) {
                my $choices = $widget->{showOnPin};
                return 'Ungueltiger Wert fuer showOnPin' if (ref($choices) ne 'HASH');
                my %keys;
                my $type = $widget->{type};
                if ($type =~ /\A(?:fhem-value|smart-card|fhem-switch|fhem-light|fhem-icon|fhem-slider|fhem-gauge|fhem-select)\z/) {
                    $keys{reading} = 1;
                    $keys{humidityReading} = 1 if ($type eq 'smart-card'
                        && $widget->{variant} eq 'climate' && exists($widget->{humidityReading}));
                } elsif ($type eq 'fhem-table') {
                    $keys{"rows.$_"} = 1 for (0 .. $#{$widget->{rows}});
                } elsif ($type eq 'thermostat' || $type eq 'fhem-solarflow' || $type eq 'fhem-solar-energy') {
                    $keys{"readings.$_"} = 1 for (keys %{$widget->{readings}});
                    if ($type eq 'fhem-solar-energy') {
                        for my $index (0 .. $#{$widget->{sections}}) {
                            $keys{"sections.$index.$_"} = 1 for (keys %{$widget->{sections}[$index]{readings}});
                        }
                    }
                }
                return 'showOnPin muss konfigurierte Werte auf echte Booleans abbilden'
                    if (grep { !$keys{$_} || !$isBool->($choices->{$_}) } keys %{$choices});
            }

            my @conditions;
            push(@conditions, $widget->{visibility}{condition}) if ($fcui && exists($widget->{visibility}));
            if (($widget->{type} eq 'text' || $widget->{type} eq 'fhem-html') && defined($widget->{html})) {
                my ($markupConditions, $markupError) = FHEMCMS_MarkupConditions($widget->{html});
                return $markupError if (defined($markupError));
                push(@conditions, @{$markupConditions});
            }
            for my $condition (@conditions) {
                $conditionRules += @{$condition->{rules}};
                for my $rule (@{$condition->{rules}}) {
                    $conditionRegex += length($rule->{value}) if ($rule->{operator} eq 'regex');
                }
            }
            return 'Zu viele Bedingungsregeln oder zu aufwendige regulaere Ausdruecke auf einer Seite'
                if ($conditionRules > 200 || $conditionRegex > 4096);

            if ($freeform) {
                my $rect = $widget->{rect};
                $err = $exact->($rect, 'rect', ['x', 'y', 'w', 'h'], ['z']);
                return $err if ($err);
                return 'Ungueltige Freeform-Koordinaten'
                    if (!$isPixelInt->($rect->{x}, 0, $canvas->{width}) || !$isPixelInt->($rect->{y}, 0, $canvas->{height})
                        || !$isPixelInt->($rect->{w}, 10, $canvas->{width}) || !$isPixelInt->($rect->{h}, 10, $canvas->{height})
                        || $rect->{x} + $rect->{w} > $canvas->{width} || $rect->{y} + $rect->{h} > $canvas->{height});
                return 'Ungueltiger Wert fuer rect.z'
                    if (exists($rect->{z}) && !$isPixelInt->($rect->{z}, 0, 9999));
                return 'Ungueltiger Wert fuer hideOnMobile'
                    if (exists($widget->{hideOnMobile}) && !$isBool->($widget->{hideOnMobile}));
                next if (!exists($widget->{grid}));
            }
            $err = $checkGrid->($widget->{grid});
            return $err if ($err);
            if ($fcui && !$freeform) {
                next if ($widgetTree && exists($widget->{placement}) && exists($widget->{placement}{parent}));
                my $grid = $widget->{grid};
                for my $other (@targetGrids) {
                    return "Ueberschneidung im Schema-$targetSchema-Raster"
                        if ($grid->{col} < $other->{col} + $other->{w}
                            && $other->{col} < $grid->{col} + $grid->{w}
                            && $grid->{row} < $other->{row} + $other->{h}
                            && $other->{row} < $grid->{row} + $grid->{h});
                }
                push(@targetGrids, $grid);
            }
        }
    }
    if ($targetSchema >= 6 && exists($config->{settings}) && $config->{settings}{sharedFreeformSize}) {
        my $start = $config->{pages}[0];
        return 'Gemeinsame Freeform-Groesse erfordert eine Freeform-Startseite'
            if (($start->{layoutMode} // '') ne 'freeform');
        for my $page (@{$config->{pages}}) {
            next if (($page->{layoutMode} // '') ne 'freeform');
            return 'Freeform-Groesse muss der Startseite entsprechen'
                if ($page->{canvas}{width} != $start->{canvas}{width} || $page->{canvas}{height} != $start->{canvas}{height});
        }
    }
    return undef;
}

# Freies HTML (fhem-html): strenge Allowlist fuer Elemente und Attribute; kein Skript und keine
# Ereignis-Attribute. Deklarative Schreibaktionen werden separat validiert.
sub FHEMCMS_ValidateLinks {
    my ($links, $pages) = @_;
    my $json = JSON::PP->new;
    my $isString = sub { defined($_[0]) && !ref($_[0]) && $json->encode($_[0]) =~ /\A"/ };
    return 'LinkWidget benoetigt 1 bis 200 Links'
        if (ref($links) ne 'ARRAY' || @{$links} < 1 || @{$links} > 200);
    my %pages = map { ref($_) eq 'HASH' && defined($_->{id}) && !ref($_->{id}) ? ($_->{id} => 1) : () } @{$pages};
    my %ids;
    my @placed;
    for my $link (@{$links}) {
        return 'Link muss ein Objekt sein' if (ref($link) ne 'HASH');
        return 'Ungueltige Linkart' if (!defined($link->{kind}) || ref($link->{kind})
            || $link->{kind} !~ /\A(?:internal|external|asset)\z/);
        my @required = (qw(id kind text showText textPosition target grid),
            $link->{kind} eq 'internal' ? 'page' : $link->{kind} eq 'asset' ? 'asset' : 'url');
        my %allowed = map { $_ => 1 } (@required, 'image',
            $link->{kind} eq 'internal' ? ('targetMode', 'modalSize') : ());
        return 'Fehlendes oder unbekanntes Linkfeld'
            if (grep { !exists($link->{$_}) } @required);
        return 'Fehlendes oder unbekanntes Linkfeld'
            if (grep { !$allowed{$_} } keys(%{$link}));
        return 'Ungueltige Link-ID' if (!$isString->($link->{id})
            || $link->{id} !~ /\A[A-Za-z0-9_-]{1,64}\z/ || $ids{$link->{id}}++);
        return 'Ungueltiger Linktext' if (!$isString->($link->{text})
            || $link->{text} !~ /\S/ || length($link->{text}) > 128 || $link->{text} =~ /[\x00-\x1f\x7f]/);
        return 'Ungueltige Linktext-Darstellung' if (!JSON::PP::is_bool($link->{showText})
            || !defined($link->{textPosition}) || ref($link->{textPosition})
            || $link->{textPosition} !~ /\A(?:above|overlay|below)\z/);
        return 'Ungueltiges Linkziel' if (!defined($link->{target}) || ref($link->{target}));
        if ($link->{kind} eq 'internal') {
            return 'Link verweist auf eine unbekannte CMS-Seite'
                if (!defined($link->{page}) || ref($link->{page}) || !$pages{$link->{page}});
            return 'Interne Links oeffnen immer im selben Fenster' if ($link->{target} ne 'self');
            return 'Ungueltiger Oeffnungsmodus' if (exists($link->{targetMode})
                && (!$isString->($link->{targetMode}) || $link->{targetMode} !~ /\A(?:page|modal)\z/));
            return 'Ungueltige Popupgroesse' if (exists($link->{modalSize})
                && (!$isString->($link->{modalSize}) || $link->{modalSize} !~ /\A(?:sm|md|lg)\z/
                    || ($link->{targetMode} // '') ne 'modal'));
        } elsif ($link->{kind} eq 'asset') {
            return 'Ungueltiger Dokumentlink' if (!defined($link->{asset}) || ref($link->{asset})
                || $link->{asset} !~ m{\A\.\./\.\./fhemcms-assets/[A-Za-z0-9_.-]{1,128}/[0-9a-f]{32}\z}
                || $link->{target} !~ /\A(?:self|tab|window)\z/);
        } else {
            return 'Ungueltige externe Link-URL' if (!defined($link->{url}) || ref($link->{url}) || length($link->{url}) > 2000);
            return 'Ungueltige externe Link-URL'
                if ($link->{url} !~ m{\Ahttps?://(?:[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:]+\])(?::([0-9]{1,5}))?(?:[/?#][A-Za-z0-9._~:/?#\[\]\@!\$&'()*+,;=%-]*)?\z});
            my $port = $1;
            return 'Ungueltiger Link-Port' if (defined($port) && ($port < 1 || $port > 65535));
            return 'Ungueltiges externes Linkziel' if ($link->{target} !~ /\A(?:self|tab|window)\z/);
        }
        return 'Ungueltiges Linkbild' if (exists($link->{image}) && (!defined($link->{image}) || ref($link->{image})
            || $link->{image} !~ m{\Amedia/[0-9a-f]{32}\.(?:png|jpg|gif|webp|svg)\z}));
        my $grid = $link->{grid};
        return 'Ungueltiges Linkraster' if (ref($grid) ne 'HASH' || join(',', sort keys %{$grid}) ne 'col,h,row,w');
        for my $key (qw(col row w h)) {
            return 'Ungueltiges Linkraster' if (!defined($grid->{$key}) || ref($grid->{$key})
                || $json->encode($grid->{$key}) !~ /\A[0-9]{1,4}\z/ || $grid->{$key} < 1);
        }
        return 'Linkraster liegt ausserhalb der Grenzen'
            if ($grid->{col} + $grid->{w} > 13 || $grid->{row} + $grid->{h} > 1001);
        for my $other (@placed) {
            return 'Linkkacheln duerfen sich nicht ueberlappen'
                if ($grid->{col} < $other->{col} + $other->{w} && $other->{col} < $grid->{col} + $grid->{w}
                    && $grid->{row} < $other->{row} + $other->{h} && $other->{row} < $grid->{row} + $grid->{h});
        }
        push(@placed, $grid);
    }
    return undef;
}

sub FHEMCMS_FreeHtmlUrl {
    my ($value) = @_;
    $value =~ s/&amp;/&/g;
    return length($value) <= 2000 && $value =~ m{\A(?:https?://(?:[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:]+\])(?::[0-9]{1,5})?(?:[/?#][A-Za-z0-9._~:/?#\@!\$&'()*+,;=%-]*)?|(?!//)(?:\.{1,2}/)*/?(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*/?(?:[?#][A-Za-z0-9._~:/?#\@!\$&'()*+,;=%-]*)?|/|\#[A-Za-z0-9_/-]{1,64})\z};
}

sub FHEMCMS_FreeHtmlCssStructure {
    my ($css) = @_;
    my %properties = map { $_ => 1 } qw(display box-sizing width height min-width max-width min-height max-height
        margin margin-top margin-right margin-bottom margin-left margin-inline margin-block margin-inline-start margin-inline-end
        padding padding-top padding-right padding-bottom padding-left padding-inline padding-block padding-inline-start padding-inline-end
        border border-top border-right border-bottom border-left border-width border-style border-color border-radius
        border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius border-collapse border-spacing
        outline outline-width outline-style outline-color outline-offset background background-color background-image
        background-size background-position background-repeat background-clip background-origin background-blend-mode
        color opacity font font-family font-size font-weight font-style font-variant font-variant-numeric line-height letter-spacing word-spacing
        text-align text-decoration text-decoration-color text-decoration-style text-transform text-overflow text-shadow
        white-space word-break overflow-wrap vertical-align list-style list-style-type list-style-position
        grid grid-template grid-template-columns grid-template-rows grid-template-areas grid-auto-columns grid-auto-rows
        grid-auto-flow grid-column grid-column-start grid-column-end grid-row grid-row-start grid-row-end grid-area
        gap row-gap column-gap flex flex-direction flex-wrap flex-flow flex-grow flex-shrink flex-basis
        justify-content justify-items justify-self align-content align-items align-self place-content place-items place-self order
        position top right bottom left inset inset-inline inset-block z-index overflow overflow-x overflow-y
        transform transform-origin transform-style perspective perspective-origin backface-visibility offset-path offset-distance offset-rotate
        animation animation-name animation-duration animation-delay animation-timing-function animation-iteration-count
        animation-direction animation-fill-mode animation-play-state transition transition-property transition-duration
        transition-delay transition-timing-function scroll-behavior scroll-snap-type scroll-snap-align scroll-snap-stop
        scroll-margin scroll-padding scrollbar-width scrollbar-color overscroll-behavior overscroll-behavior-x overscroll-behavior-y
        box-shadow filter backdrop-filter -webkit-backdrop-filter cursor pointer-events user-select -webkit-user-select
        object-fit object-position aspect-ratio visibility isolation mix-blend-mode clip-path
        fill fill-rule fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray
        stroke-dashoffset text-anchor dominant-baseline paint-order vector-effect stop-color stop-opacity
        border-inline border-inline-start border-inline-end border-block border-block-start border-block-end
        border-start-start-radius border-start-end-radius border-end-start-radius border-end-end-radius
        font-stretch font-kerning font-feature-settings font-variation-settings
        content text-indent text-decoration-line text-decoration-thickness text-underline-offset text-wrap text-orientation
        hyphens writing-mode direction unicode-bidi
        columns column-count column-width column-rule column-rule-width column-rule-style column-rule-color
        column-span break-before break-after break-inside
        float clear background-attachment background-position-x background-position-y
        translate rotate scale clip-rule stroke-miterlimit shape-rendering color-interpolation);
    my %functions = map { lc($_) => 1 } qw(url var calc min max clamp rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix
        linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient
        repeat minmax fit-content translate translateX translateY translateZ translate3d scale scaleX scaleY scaleZ scale3d
        rotate rotateX rotateY rotateZ rotate3d skew skewX skewY matrix matrix3d perspective
        cubic-bezier steps linear blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia
        inset circle ellipse polygon path
        abs sign mod rem round sin cos tan asin acos atan atan2 pow sqrt hypot);
    my (@tokens, @stack, @brackets);
    my ($text, $quote) = ('', '');
    for my $char (split(//, $css)) {
        if ($quote ne '') {
            $text .= $char;
            $quote = '' if ($char eq $quote);
        } elsif ($char eq '"' || $char eq "'") {
            $quote = $char;
            $text .= $char;
        } elsif ($char eq '(' || $char eq '[') {
            push(@brackets, $char);
            $text .= $char;
        } elsif ($char eq ')' || $char eq ']') {
            my $open = pop(@brackets);
            return 0 if (!defined($open) || $open ne ($char eq ')' ? '(' : '['));
            $text .= $char;
        } elsif (!@brackets && $char =~ /[{};]/) {
            $text =~ s/\A\s+|\s+\z//g;
            push(@tokens, [$char, $text]);
            $text = '';
        } else {
            $text .= $char;
        }
    }
    return 0 if ($quote ne '' || @brackets);
    $text =~ s/\A\s+|\s+\z//g;
    push(@tokens, [';', $text]) if ($text ne '');
    my $declaration = sub {
        my ($value) = @_;
        return 1 if ($value eq '');
        return 0 if ($value !~ /\A([A-Za-z-][A-Za-z0-9_-]*)\s*:\s*(.+)\z/s);
        my ($name, $body) = (lc($1), $2);
        $body =~ s/\s*!important\s*\z//i;
        $body =~ s/\A\s+|\s+\z//g;
        return 0 if (!$properties{$name} && $name !~ /\A--[A-Za-z0-9_-]{1,64}\z/);
        return 0 if ($name eq 'z-index' && $body ne 'auto' && ($body !~ /\A-?[0-9]+\z/ || $body > 100));
        $body =~ s/"[^"]*"|'[^']*'//g;
        return 0 if ($body =~ /[\@{}]/);
        while ($body =~ /([A-Za-z-][A-Za-z0-9-]*)\s*\(/g) {
            return 0 if (!$functions{lc($1)});
        }
        return 1;
    };
    my $hasBlocks = scalar(grep { $_->[0] eq '{' || $_->[0] eq '}' } @tokens);
    for my $token (@tokens) {
        my ($delimiter, $value) = @{$token};
        my $context = @stack ? $stack[-1] : '';
        if ($delimiter eq '{') {
            return 0 if ($context eq 'declarations');
            if ($value =~ /\A\@(?:media|supports|container|layer)\b/i) {
                push(@stack, 'rules');
            } elsif ($value =~ /\A\@(?:-webkit-)?keyframes\s+[A-Za-z_][A-Za-z0-9_-]*\z/i) {
                push(@stack, 'keyframes');
            } elsif ($value ne '' && $value !~ /\A\@/ && $value !~ /:host(?:-context)?\b/i
                && ($context ne 'keyframes' || $value =~ /\A(?:(?:from|to|[0-9]+(?:\.[0-9]+)?%)\s*,?\s*)+\z/i)) {
                push(@stack, 'declarations');
            } else {
                return 0;
            }
        } elsif ($delimiter eq '}') {
            return 0 if (!@stack || ($context eq 'declarations' ? !$declaration->($value) : $value ne ''));
            pop(@stack);
        } elsif ($context eq 'declarations') {
            return 0 if (!$declaration->($value));
        } elsif ($value ne '' && $value !~ /\A\@import\s+"cms-validated-resource"(?:\s+[^{};]+)?\z/i) {
            return 0 if (@stack || $hasBlocks || !$declaration->($value));
        }
    }
    return !@stack;
}

sub FHEMCMS_FreeHtmlCss {
    my ($css) = @_;
    $css =~ s/<!--(?:(?!-->).)*-->//gs;
    $css =~ s/&quot;/"/g;
    $css =~ s/&#39;/'/g;
    $css =~ s/&amp;/&/g;
    return 0 if ($css =~ /&(?:\#[0-9]+|\#x[0-9a-f]+|[a-z]+);/i);
    $css =~ s{/\*.*?\*/}{}gs;
    $css =~ s{\{\{\s*[A-Za-z0-9_.-]+:\@?[A-Za-z0-9_.-]+(?:\s*\|\s*(?:int|round\([0-6]\)|default\(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)\)))*\s*\}\}}{0}g;
    return 0 if ($css =~ m~/\*|\*/|\{\{|expression\s*\(|(?:\A|[;{])\s*(?:behavior|-moz-binding)\s*:|javascript:|[<\\]~i);
    my $valid = 1;
    $css =~ s{url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^()\s"']+))\s*\)}{
        my $url = defined($1) ? $1 : defined($2) ? $2 : $3;
        $valid = 0 if (!FHEMCMS_FreeHtmlUrl($url));
        '"cms-validated-resource"';
    }gei;
    $css =~ s{\@import\s+(?:"([^"]*)"|'([^']*)')}{
        my $url = defined($1) ? $1 : $2;
        $valid = 0 if ($url ne 'cms-validated-resource' && !FHEMCMS_FreeHtmlUrl($url));
        '@import "cms-validated-resource"';
    }gei;
    return $valid && $css !~ /url\s*\(/i && FHEMCMS_FreeHtmlCssStructure($css);
}

sub FHEMCMS_FreeHtmlExtraAttribute {
    my ($tag, $name, $value) = @_;
    if ($tag eq 'animate') {
        return $value =~ /\A(?:x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|dx|dy|width|height|d|points|opacity|fill|stroke|fill-opacity|stroke-opacity|stroke-width|stroke-dasharray|stroke-dashoffset|font-size|letter-spacing|stop-color|stop-opacity)\z/ if ($name eq 'attributename');
        return $value =~ /\A(?:XML|CSS|auto)\z/ if ($name eq 'attributetype');
        return length($value) <= 4000 && $value =~ /\A[A-Za-z0-9#.,;%()+\s-]+\z/
            && $value !~ /url|expression|behavior|binding|javascript/i if ($name =~ /\A(?:from|to|by|values)\z/);
        return $value =~ /\A(?:indefinite|-?[0-9]+(?:\.[0-9]+)?(?:ms|s|min|h)?|[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\.[0-9]+)?)\z/
            if ($name =~ /\A(?:begin|end|dur|repeatdur|min|max)\z/);
        return $value =~ /\A(?:indefinite|[0-9]+(?:\.[0-9]+)?)\z/ if ($name eq 'repeatcount');
        return $value =~ /\A(?:freeze|remove)\z/ if ($name eq 'fill');
        return $value =~ /\A(?:discrete|linear|paced|spline)\z/ if ($name eq 'calcmode');
        return $value =~ /\A(?:replace|sum)\z/ if ($name eq 'additive');
        return $value =~ /\A(?:none|sum)\z/ if ($name eq 'accumulate');
        return $value =~ /\A(?:always|whenNotActive|never)\z/ if ($name eq 'restart');
        return length($value) <= 4000 && $value =~ /\A[0-9.;\s]+\z/ if ($name =~ /\A(?:keytimes|keysplines|keypoints)\z/);
        return 0 if ($name eq 'href' || $name eq 'transform');
    }
    return $value =~ /\A[A-Za-z][A-Za-z0-9_-]{0,63}\z/ if ($name eq 'id');
    return $value eq 'button' if ($tag eq 'button' && $name eq 'type');
    return $value =~ /\A[A-Za-z0-9_.-]{1,64}\z/
        if ($name eq 'set-device' && $tag =~ /\A(?:button|div|span|a)\z/);
    return FHEMCMS_FreeHtmlSetCommand($value)
        if ($name eq 'set-cmd' && $tag =~ /\A(?:button|div|span|a)\z/);
    return 0 if ($name =~ /\Adata-cms-/);
    return length($value) <= 200 if ($name =~ /\A(?:aria-[a-z-]+|data-[a-z0-9-]+|role)\z/);
    if (($tag eq 'a' && $name eq 'href') || ($tag eq 'img' && $name eq 'src')) {
        return 1 if ($value =~ /\A\{\{\s*[A-Za-z0-9_.-]+:\@?[A-Za-z0-9_.-]+\s*\}\}\z/);
        return FHEMCMS_FreeHtmlUrl($value);
    }
    return $value eq '_blank' || $value eq '_self' if ($tag eq 'a' && $name eq 'target');
    return $value =~ /\A(?:(?:noopener|noreferrer|nofollow|external|author|help|license|next|prev|search|tag)\s*)*\z/
        if ($tag eq 'a' && $name eq 'rel');
    return length($value) <= 200 if ($tag eq 'img' && $name eq 'alt');
    return $value =~ /\A[0-9]{1,5}(?:\.[0-9]{1,3})?(?:px|em|rem|%)?\z/
        if (($tag eq 'img' || $tag eq 'svg' || $tag eq 'rect' || $tag eq 'mask' || $tag eq 'use' || $tag eq 'iframe') && ($name eq 'width' || $name eq 'height'));
    return $value =~ /\A(?:[0-9]{1,5}(?:\.[0-9]{1,3})?(?:px|em|rem|%)?|(?:0?\.)?[0-9]{1,3})\z/
        if ($tag eq 'pattern' && ($name eq 'width' || $name eq 'height'));
    return $value eq 'userSpaceOnUse' || $value eq 'objectBoundingBox'
        if ($tag eq 'pattern' && ($name eq 'patternunits' || $name eq 'patterncontentunits'));
    if ($tag eq 'iframe' && $name eq 'src') {
        return 1 if ($value =~ /\A\{\{\s*[A-Za-z0-9_.-]+:\@?[A-Za-z0-9_.-]+\s*\}\}\z/);
        $value =~ s{\{\{\s*[A-Za-z0-9_.-]+:\@?[A-Za-z0-9_.-]+(?:\s*\|\s*(?:int|round\([0-6]\)))*\s*\}\}}{0}g
            if ($value =~ m{\Ahttps://(?:www\.)?openstreetmap\.org/export/embed\.html\?});
        return FHEMCMS_FreeHtmlUrl($value);
    }
    return $value eq 'lazy' || $value eq 'eager' if (($tag eq 'iframe' || $tag eq 'img') && $name eq 'loading');
    return $value eq '0' if ($tag eq 'iframe' && $name eq 'frameborder');
    return $value eq 'yes' || $value eq 'no' || $value eq 'auto' if ($tag eq 'iframe' && $name eq 'scrolling');
    return $value eq 'http://www.w3.org/2000/svg' if ($tag eq 'svg' && $name eq 'xmlns');
    return $value =~ /\A\#[A-Za-z][A-Za-z0-9_-]{0,63}\z/ if ($tag eq 'use' && $name eq 'href');
    if ($tag =~ /\A(?:svg|g|path|rect|circle|ellipse|line|polyline|polygon|text|tspan|defs|lineargradient|radialgradient|stop|clippath|mask|use|pattern|title|desc)\z/
        && $name =~ /\A(?:viewbox|preserveaspectratio|d|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|dx|dy|points|transform|fill|stroke|stroke-width|fill-rule|fill-opacity|stroke-opacity|stroke-linecap|stroke-linejoin|stroke-dasharray|stroke-dashoffset|opacity|text-anchor|dominant-baseline|font-size|font-weight|offset|stop-color|stop-opacity|gradientunits|gradienttransform|spreadmethod|letter-spacing|clip-path|mask|clippathunits|maskunits|maskcontentunits|patternunits|patterncontentunits|patterntransform)\z/) {
        if ($value =~ /\{\{/) {
            return 0 if ($name !~ /\A(?:transform|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|dx|dy|stroke-dasharray|stroke-dashoffset|letter-spacing|opacity|fill-opacity|stroke-opacity)\z/);
            $value =~ s{\{\{\s*[A-Za-z0-9_.-]+:\@?[A-Za-z0-9_.-]+(?:\s*\|\s*(?:int|round\([0-6]\)|default\(-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)\)))*\s*\}\}}{0}g;
        }
        return length($value) <= 4000 && $value !~ /[<>&\\{}]/
            && ($value !~ /url\s*\(/i || $value =~ /\Aurl\(\#[A-Za-z][A-Za-z0-9_-]{0,63}\)\z/)
            && $value !~ /\@import|expression|behavior|binding|javascript:/i;
    }
    return 0;
}

sub FHEMCMS_FreeHtmlSetCommand {
    my ($command) = @_;
    return defined($command) && !ref($command) && length($command) <= 512
        && $command =~ /\A[A-Za-z0-9_.-]{1,128}(?: [A-Za-z0-9_.:+,\/%=-]{1,128})*\z/;
}

sub FHEMCMS_ValidateCondition {
    my ($condition) = @_;
    return 'Ungueltige Bedingung'
        if (ref($condition) ne 'HASH'
            || (join(',', sort keys %{$condition}) ne 'join,rules'
                && join(',', sort keys %{$condition}) ne 'expression,join,rules')
            || !defined($condition->{join}) || ref($condition->{join})
            || $condition->{join} !~ /\A(?:and|or)\z/
            || ref($condition->{rules}) ne 'ARRAY'
            || @{$condition->{rules}} < 1 || @{$condition->{rules}} > 20);
    my $json = JSON::PP->new->allow_nonref;
    for my $rule (@{$condition->{rules}}) {
        return 'Ungueltige Bedingungsregel'
            if (ref($rule) ne 'HASH' || join(',', sort keys %{$rule}) ne 'device,operator,reading,value');
        for my $key (qw(device reading operator value)) {
            return 'Ungueltige Bedingungsregel'
                if (!defined($rule->{$key}) || ref($rule->{$key}) || $json->encode($rule->{$key}) !~ /\A"/);
        }
        return 'Ungueltige Bedingungsregel'
            if ($rule->{device} !~ /\A[A-Za-z0-9_.-]{1,64}\z/
                || $rule->{reading} !~ /\A\@?[A-Za-z0-9_.-]{1,64}\z/
                || $rule->{operator} !~ /\A(?:==|!=|<|<=|>|>=|contains|regex)\z/
                || length($rule->{value}) > 1024 || $rule->{value} =~ /[\x00-\x1f\x7f]/);
        if ($rule->{operator} =~ /\A(?:<|<=|>|>=)\z/) {
            return 'Numerischer Vergleich benoetigt eine gueltige Zahl'
                if ($rule->{value} !~ /\A[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?\z/
                    || !POSIX::isfinite(0 + $rule->{value}));
        }
        if ($rule->{operator} eq 'regex') {
            my $pattern = $rule->{value};
            return 'Ungueltiger regulaerer Ausdruck' if (length($pattern) > 128);
            $pattern =~ s/\A\^//;
            my $trailing = 0;
            if ($pattern =~ /\$\z/) {
                my $prefix = substr($pattern, 0, -1);
                $trailing++ while ($prefix =~ /\\\z/ && chop($prefix));
                chop($pattern) if ($trailing % 2 == 0);
            }
            return 'Ungueltiger regulaerer Ausdruck'
                if ($pattern !~ /\A(?:\\[\\.^\$*+?]|[^\\.^\$*+?()\[\]{}|]|\.)[+*?]?(?:(?:\\[\\.^\$*+?]|[^\\.^\$*+?()\[\]{}|]|\.)[+*?]?)*\z/
                    && $pattern ne '');
        }
    }
    if (exists($condition->{expression})) {
        my (%seen, $nodes);
        my $walk;
        $walk = sub {
            my ($node, $depth) = @_;
            return 0 if (++$nodes > 60 || $depth > 8 || ref($node) ne 'HASH');
            my $keys = join(',', sort keys %{$node});
            if ($keys eq 'rule') {
                my $index = $node->{rule};
                return 0 if (!defined($index) || ref($index)
                    || $json->encode($index) !~ /\A(?:0|[1-9][0-9]*)\z/
                    || $index >= @{$condition->{rules}} || $seen{$index}++);
                return 1;
            }
            return 0 if (($keys ne 'children,op' && $keys ne 'children,not,op')
                || !defined($node->{op}) || ref($node->{op}) || $node->{op} !~ /\A(?:and|or|xor)\z/
                || (exists($node->{not}) && !JSON::PP::is_bool($node->{not}))
                || ref($node->{children}) ne 'ARRAY'
                || @{$node->{children}} < 1 || @{$node->{children}} > 20);
            for my $child (@{$node->{children}}) {
                return 0 if (!$walk->($child, $depth + 1));
            }
            return 1;
        };
        my $valid = ref($condition->{expression}) eq 'HASH'
            && exists($condition->{expression}{children})
            && $walk->($condition->{expression}, 1)
            && keys(%seen) == @{$condition->{rules}};
        undef $walk;
        return 'Ungueltiger Bedingungsausdruck' if (!$valid);
    }
    return undef;
}

sub FHEMCMS_ValidateConditionMarkup {
    my ($value) = @_;
    return 'Ungueltige Bedingungsmarkierung'
        if (!defined($value) || ref($value) || length($value) > 50000
            || $value !~ /\A(?:[0-9a-f]{2})+\z/);
    my $condition = eval { JSON::PP->new->utf8->decode(pack('H*', $value)) };
    return 'Ungueltige Bedingungsmarkierung' if ($@);
    return FHEMCMS_ValidateCondition($condition);
}

sub FHEMCMS_MarkupConditions {
    my ($markup) = @_;
    my @conditions;
    $markup =~ s/<!--(?:(?!-->).)*-->//gs;
    while ($markup =~ /<(?:span|div)((?:\s+[a-z][a-z0-9-]*\s*=\s*"[^"]*")*)\s*\/?>/gi) {
        my $attrs = $1;
        while ($attrs =~ /\sdata-cms-(?:if|unless)\s*=\s*"([0-9a-f]+)"/gi) {
            my $encoded = $1;
            my $error = FHEMCMS_ValidateConditionMarkup($encoded);
            return (undef, $error) if (defined($error));
            push(@conditions, JSON::PP->new->utf8->decode(pack('H*', $encoded)));
        }
    }
    return (\@conditions, undef);
}

sub FHEMCMS_ValidateFreeHtml {
    my ($html) = @_;
    return 'kein Text' if (ref($html) || !defined($html));
    return 'zu lang' if (length($html) > $FHEMCMS_MAX_FREE_HTML);
    return 'enthaelt Steuerzeichen' if ($html =~ /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/);

    my %tags = map { $_ => 1 } qw(div span button p h1 h2 h3 h4 strong b em i u small br hr ul ol li
        table thead tbody tr th td style h5 h6 section article header footer main aside nav figure figcaption
        details summary dl dt dd pre code blockquote sub sup mark caption tfoot a img svg g path rect circle
        ellipse line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask use pattern animate title desc iframe);
    my %attrs = map { $_ => 1 } qw(class style title colspan rowspan data-cms-class data-cms-if data-cms-unless device reading filter);

    $html =~ s/<!--(?:(?!-->).)*-->//gs;
    return 'Unvollstaendige Kommentare oder Sonderkonstrukte sind nicht erlaubt' if ($html =~ /<(?:!|\?)/);

    my $rest = $html;
    while ($rest =~ /<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[A-Za-z][A-Za-z0-9-]*\s*=\s*"[^"]*")*)\s*(\/?)>/g) {
        my ($close, $tag, $attrText) = ($1, lc($2), $3);
        return "Element <$tag> nicht erlaubt" if (!$tags{$tag});
        return 'Attribute in Endtag' if ($close && $attrText ne '');
        my %seen;
        while ($attrText =~ /\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*"([^"]*)"/g) {
            my ($name, $value) = (lc($1), $2);
            return "Attribut '$name' nicht erlaubt"
                if (!$attrs{$name} && !FHEMCMS_FreeHtmlExtraAttribute($tag, $name, $value));
            return 'Doppelte Bedingungsmarkierung' if ($seen{$name}++ && $name =~ /\Adata-cms-(?:if|unless)\z/);
            if ($name eq 'data-cms-if' || $name eq 'data-cms-unless') {
                return 'Bedingungsmarkierung nur auf span oder div erlaubt' if ($tag ne 'span' && $tag ne 'div');
                my $error = FHEMCMS_ValidateConditionMarkup($value);
                return $error if (defined($error));
            }
            return 'Ungueltiges style-Attribut' if ($name eq 'style' && !FHEMCMS_FreeHtmlCss($value));
            return 'Ungueltiges class-Attribut' if ($name eq 'class' && $value !~ /\A[A-Za-z0-9_ -]{0,200}\z/);
            return 'Ungueltiges colspan/rowspan' if (($name eq 'colspan' || $name eq 'rowspan') && $value !~ /\A[1-9][0-9]?\z/);
            return 'Ungueltiger Device-Name im Attribut device' if ($name eq 'device' && $value !~ /\A[A-Za-z0-9_.-]{1,64}\z/);
            return 'Ungueltiger Reading-Name im Attribut reading' if ($name eq 'reading' && $value !~ /\A\@?[A-Za-z0-9_.-]{1,64}\z/);
            return 'Ungueltiger Filter im Attribut filter'
                if ($name eq 'filter' && $value !~ /\A\s*(?:[a-z]+(?:\([^()|{}"<>]{0,80}\))?(?:\s*\|\s*[a-z]+(?:\([^()|{}"<>]{0,80}\))?)*)?\s*\z/);
            if ($name eq 'data-cms-class') {
                for my $part (grep { $_ ne '' && $_ !~ /\A\s*\z/ } split(/;/, $value)) {
                    return 'Ungueltige Bedingung in data-cms-class'
                        if ($part !~ /\A\s*[A-Za-z0-9_.-]+:\@?[A-Za-z0-9_.-]+\s*(?:>=|<=|!=|=|>|<)\s*[^:;<>"]{0,40}?\s*:\s*[A-Za-z0-9_-]{1,40}\s*\z/);
                }
            }
        }
        return 'Die Attribute device und reading gehoeren zusammen' if (!!$seen{device} != !!$seen{reading});
        return 'Doppelte Bedingungsmarkierung' if ($seen{'data-cms-if'} && $seen{'data-cms-unless'});
        return 'Die Attribute set-device und set-cmd gehoeren zusammen'
            if (!!$seen{'set-device'} != !!$seen{'set-cmd'});
    }
    # Jedes verbliebene '<' muss zu einem erlaubten Tag gehoeren (oben geprueft); nackte '<' oder '>' in Attributen sind unzulaessig.
    my $stripped = $html;
    $stripped =~ s/<\/?[A-Za-z][A-Za-z0-9]*(?:\s+[A-Za-z][A-Za-z0-9-]*\s*=\s*"[^"]*")*\s*\/?>//g;
    return 'unvollstaendiges oder ungueltiges Element' if ($stripped =~ /</);
    while ($html =~ m{<style(?:\s[^>]*)?>(.*?)</style>}gis) {
        return 'Ungueltiges style-Element' if ($1 =~ /\{\{/ || !FHEMCMS_FreeHtmlCss($1));
    }
    return undef;
}

# Prueft HTML strikt gegen eine Allowlist. Der Editor serialisiert nur diese Teilmenge;
# alles andere wird abgelehnt statt umgeschrieben.
sub FHEMCMS_ValidateHtml {
    my ($html) = @_;
    return 'kein Text' if (ref($html) || !defined($html));
    return 'zu lang' if (length($html) > $FHEMCMS_MAX_HTML);
    return 'enthaelt Steuerzeichen' if ($html =~ /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/);

    my %align = map { $_ => 1 } qw(cms-align-left cms-align-center cms-align-right);
    my %imageClass = map { $_ => 1 } qw(cms-img-left cms-img-right cms-img-center cms-img-full),
        map { 'cms-w-' . $_ } 1 .. 100;
    my %tags = (
        p => {class => \%align}, h1 => {class => \%align}, h2 => {class => \%align},
        h3 => {class => \%align}, blockquote => {class => \%align},
        th => {class => \%align}, td => {class => \%align},
        strong => {}, em => {}, u => {}, s => {}, code => {},
        span => {style => 1, 'data-cms-if' => 1, 'data-cms-unless' => 1}, ul => {}, ol => {}, li => {},
        table => {}, thead => {}, tbody => {}, tr => {},
        a => {href => 1}, img => {src => 1, alt => 1, class => \%imageClass},
        br => {void => 1}, hr => {void => 1},
    );
    $tags{img}{void} = 1;

    my @stack;
    my $count = 0;
    my $text = $html;
    pos($text) = 0;
    while (pos($text) < length($text)) {
        next if ($text =~ /\G[^<>&]+/gc);
        next if ($text =~ /\G&(?:amp|lt|gt|quot|nbsp|#39);/gc);
        if ($text =~ /\G<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z][a-z-]*="[^"<>]*")*)\s*>/gc) {
            my ($closing, $tag, $attrs) = ($1, $2, $3);
            return "Tag '$tag' ist nicht erlaubt" if (!$tags{$tag});
            return 'zu viele Elemente' if (++$count > 3000);
            if ($closing) {
                return "Unerwartetes Ende von '$tag'" if ($attrs ne '' || !@stack || $stack[-1] ne $tag);
                pop(@stack);
                next;
            }
            my %seen;
            while ($attrs =~ /\s+([a-z][a-z-]*)="([^"<>]*)"/g) {
                my ($attr, $value) = ($1, $2);
                return "Attribut '$attr' ist bei '$tag' nicht erlaubt" if (!$tags{$tag}{$attr} || $seen{$attr}++);
                (my $plain = $value) =~ s/&(?:amp|quot|#39|nbsp|lt|gt);/ /g;
                return 'ungueltige Zeichenfolge in Attribut' if ($plain =~ /&/);
                (my $decoded = $value) =~ s/&amp;/&/g;
                if ($attr eq 'data-cms-if' || $attr eq 'data-cms-unless') {
                    my $error = FHEMCMS_ValidateConditionMarkup($value);
                    return $error if (defined($error));
                } elsif ($attr eq 'href') {
                    return 'ungueltiger Link'
                        if ($decoded !~ m{\A(?:https?://[A-Za-z0-9._~:/?\#\[\]\@!\$&'()*+,;=%-]{1,2000}|mailto:[A-Za-z0-9._%+-]{1,64}\@[A-Za-z0-9.-]{1,255}|\#/[A-Za-z0-9_-]{1,64}|\.\./\.\./fhemcms-assets/[A-Za-z0-9_.-]{1,128}/[0-9a-f]{32})\z});
                } elsif ($attr eq 'src') {
                    return 'ungueltige Bildquelle'
                        if ($decoded !~ m{\Amedia/[0-9a-f]{32}\.(?:png|jpg|gif|webp|svg)\z});
                } elsif ($attr eq 'style') {
                    return 'ungueltige Farbe'
                        if ($value !~ /\A(?:color:\#[0-9a-f]{6}(?:;background-color:\#[0-9a-f]{6})?|background-color:\#[0-9a-f]{6})\z/);
                } elsif ($attr eq 'alt') {
                    return 'ungueltiger Alternativtext' if (length($decoded) > 200);
                } else {
                    my @classes = split(/ /, $value);
                    return 'ungueltige Klasse' if (!@classes || grep { !$tags{$tag}{class}{$_} } @classes);
                }
                return 'Doppelte Bedingungsmarkierung' if ($seen{'data-cms-if'} && $seen{'data-cms-unless'});
            }
            return "'$tag' braucht ein Pflichtattribut"
                if (($tag eq 'a' && $attrs !~ /\shref="/) || ($tag eq 'img' && $attrs !~ /\ssrc="/));
            if (!$tags{$tag}{void}) {
                push(@stack, $tag);
                return 'zu tief verschachtelt' if (@stack > 30);
            }
            next;
        }
        return 'ungueltige Zeichenfolge an Position ' . pos($text);
    }
    return 'nicht geschlossene Elemente' if (@stack);
    return undef;
}

sub FHEMCMS_MediaDir {
    my ($name) = @_;
    my $modPath = $main::attr{global}{modpath};
    return ('FHEM global modpath ist nicht gesetzt') if (!defined($modPath) || $modPath eq '');
    my $root = abs_path($modPath);
    return ('FHEM global modpath verweist nicht auf ein Verzeichnis') if (!defined($root) || !-d $root);
    my $cmsRoot = abs_path(File::Spec->catdir($root, 'www', 'fhem-cms'));
    my $pageDir = File::Spec->catdir($root, 'www', 'fhem-cms', $name);
    return ('Die Startseite des Devices existiert nicht') if (!-d $pageDir || -l $pageDir);
    my $realPage = abs_path($pageDir);
    return ('Das Device-Verzeichnis liegt ausserhalb von www/fhem-cms')
        if (!defined($cmsRoot) || !defined($realPage) || !FHEMCMS_IsChildPath($realPage, $cmsRoot));
    my $mediaDir = File::Spec->catdir($realPage, 'media');
    return ('Das Medienverzeichnis ist ein Symlink') if (-l $mediaDir);
    return (undef, $mediaDir);
}

# Logische Icon-Namen (wie FHEMWEB sie unter /icons/<name> ausliefert) aus www/images/<Stil>/.
sub FHEMCMS_ListIcons {
    my $modPath = $main::attr{global}{modpath};
    return () if (!defined($modPath) || $modPath eq '');
    my $imageDir = File::Spec->catdir($modPath, 'www', 'images');
    my %names;
    my $scan;
    $scan = sub {
        my ($dir, $prefix, $depth) = @_;
        return if ($depth > 4 || keys(%names) >= $FHEMCMS_MAX_ICONS);
        opendir(my $dh, $dir) or return;
        my @entries = sort grep { $_ !~ /\A\./ } readdir($dh);
        closedir($dh);
        for my $entry (@entries) {
            my $path = File::Spec->catfile($dir, $entry);
            next if (-l $path);
            if (-d $path) {
                $scan->($path, $prefix . $entry . '/', $depth + 1);
            } elsif ($entry =~ /\A(.+)\.(?:svg|png|gif|jpe?g)\z/i) {
                my $logical = $prefix . $1;
                next if ($logical !~ $FHEMCMS_ICON_NAME || $logical =~ m{\A(?:weather/|dashboardicons|fhemicon|favicon)});
                $names{$logical} = 1;
            }
        }
    };
    if (opendir(my $dh, $imageDir)) {
        my @styles = sort grep { $_ !~ /\A\./ && -d File::Spec->catdir($imageDir, $_) && !-l File::Spec->catdir($imageDir, $_) } readdir($dh);
        closedir($dh);
        $scan->(File::Spec->catdir($imageDir, $_), '', 0) for @styles;
    }
    return sort keys %names;
}

sub FHEMCMS_ListMedia {
    my ($mediaDir) = @_;
    opendir(my $dh, $mediaDir) or return ();
    my @files = sort grep { $_ =~ $FHEMCMS_MEDIA_NAME && !-l File::Spec->catfile($mediaDir, $_) } readdir($dh);
    closedir($dh);
    return @files;
}

# Speichert ein hochgeladenes Bild (Base64). Der Typ wird am Dateikopf erkannt, nicht am Namen.
sub FHEMCMS_StoreMedia {
    my ($name, $base64) = @_;
    return ('Bild ist zu gross') if (length($base64) > int($FHEMCMS_MAX_MEDIA_BYTES * 4 / 3) + 8);
    return ('Ungueltige Base64-Daten') if ($base64 !~ /\A[A-Za-z0-9+\/]+={0,2}\z/ || length($base64) % 4);
    my $data = decode_base64($base64);
    return ('Bild ist leer oder zu gross') if (length($data) < 16 || length($data) > $FHEMCMS_MAX_MEDIA_BYTES);

    my $ext;
    if (substr($data, 0, 8) eq "\x89PNG\r\n\x1a\n") {
        $ext = 'png';
    } elsif (substr($data, 0, 3) eq "\xff\xd8\xff") {
        $ext = 'jpg';
    } elsif (substr($data, 0, 6) eq 'GIF87a' || substr($data, 0, 6) eq 'GIF89a') {
        $ext = 'gif';
    }
    return ('Nur PNG-, JPEG- und GIF-Bilder sind erlaubt') if (!defined($ext));
    my $policyError = FHEMCMS_AssetLegacyPolicy($name, $ext, $data);
    return ($policyError) if (defined($policyError));

    my ($error, $mediaDir) = FHEMCMS_MediaDir($name);
    return ($error) if (defined($error));
    if (!-d $mediaDir) {
        my $errors;
        make_path($mediaDir, {error => \$errors});
        return (FHEMCMS_PathError('Medienverzeichnis konnte nicht angelegt werden', $mediaDir, $errors))
            if (ref($errors) eq 'ARRAY' && @{$errors});
    }

    my $file = md5_hex($data) . ".$ext";
    my $target = File::Spec->catfile($mediaDir, $file);
    return (undef, $file, 0, sha256_hex($data)) if (-f $target && !-l $target);
    return ('Es sind hoechstens ' . $FHEMCMS_MAX_MEDIA_FILES . ' Bilder pro Device erlaubt')
        if (scalar(FHEMCMS_ListMedia($mediaDir)) >= $FHEMCMS_MAX_MEDIA_FILES);

    my $tmp = File::Spec->catfile($mediaDir, ".upload-$$-" . time() . '.tmp');
    sysopen(my $out, $tmp, O_CREAT | O_EXCL | O_WRONLY, 0644)
        or return ("Bild konnte nicht gespeichert werden: $!");
    binmode($out);
    my $ok = print {$out} $data;
    $ok = close($out) && $ok;
    if (!$ok || !rename($tmp, $target)) {
        my $reason = $!;
        unlink($tmp);
        return ("Bild konnte nicht gespeichert werden: $reason");
    }
    return (undef, $file, 1, sha256_hex($data));
}

sub FHEMCMS_RegisterMagicMediaCleanup {
    my ($name, $file, $created, $digest, $token) = @_;
    my $now = time();
    FHEMCMS_PruneMagicMediaCleanup($now);
    my $key = "$name\0$file";
    my $entry = $FHEMCMS_MAGIC_MEDIA_CLEANUP{$key};
    return if (!$created && !$entry);
    $entry //= $FHEMCMS_MAGIC_MEDIA_CLEANUP{$key} = {name => $name, file => $file, leases => {}};
    return 'Ungueltige oder bereits verwendete Bereinigungskennung'
        if (exists($entry->{leases}{$token}));
    $entry->{leases}{$token} = {digest => $digest, expires => $now + $FHEMCMS_MAGIC_MEDIA_CLEANUP_TTL};
    return undef;
}

sub FHEMCMS_PruneMagicMediaCleanup {
    my ($now) = @_;
    for my $key (keys %FHEMCMS_MAGIC_MEDIA_CLEANUP) {
        my $entry = $FHEMCMS_MAGIC_MEDIA_CLEANUP{$key};
        delete($entry->{leases}{$_})
            for grep { $entry->{leases}{$_}{expires} <= $now } keys %{$entry->{leases}};
        delete($FHEMCMS_MAGIC_MEDIA_CLEANUP{$key}) if (!keys(%{$entry->{leases}}));
    }
}

sub FHEMCMS_MagicMediaCleanupCapacity {
    my ($token) = @_;
    return 'Ungueltige Bereinigungskennung' if (!defined($token) || ref($token) || $token !~ /\A[0-9a-f]{32}\z/);
    my $now = time();
    FHEMCMS_PruneMagicMediaCleanup($now);
    my $count = 0;
    for my $entry (values %FHEMCMS_MAGIC_MEDIA_CLEANUP) {
        return 'Ungueltige oder bereits verwendete Bereinigungskennung' if (exists($entry->{leases}{$token}));
        $count += keys(%{$entry->{leases}});
    }
    return 'Zu viele ausstehende Magic-Bildbereinigungen' if ($count >= $FHEMCMS_MAGIC_MEDIA_CLEANUP_LEASE_MAX);
    return 'Zu viele ausstehende Magic-Bildbereinigungen'
        if (keys(%FHEMCMS_MAGIC_MEDIA_CLEANUP) >= $FHEMCMS_MAGIC_MEDIA_CLEANUP_MAX);
    return undef;
}

sub FHEMCMS_CleanupMagicMedia {
    my ($name, $relative, $token) = @_;
    return 'Ungueltiger Medienpfad' if (!defined($relative) || ref($relative));
    my ($file) = $relative =~ m{\Amedia/([0-9a-f]{32}\.(?:png|jpg|gif))\z};
    return 'Ungueltiger Medienpfad' if (!defined($file));
    return 'Ungueltige Bereinigungskennung'
        if (!defined($token) || ref($token) || $token !~ /\A[0-9a-f]{32}\z/);
    my $key = "$name\0$file";
    FHEMCMS_PruneMagicMediaCleanup(time());
    my $entry = $FHEMCMS_MAGIC_MEDIA_CLEANUP{$key};
    return undef if (!$entry || !exists($entry->{leases}{$token}));
    my $pending = $entry->{leases}{$token};
    if (keys(%{$entry->{leases}}) > 1) {
        delete($entry->{leases}{$token});
        return undef;
    }

    my ($error, $mediaDir) = FHEMCMS_MediaDir($name);
    return $error if (defined($error));
    my $path = File::Spec->catfile($mediaDir, $file);
    return 'Magic-Hintergrund ist ein Symlink; Bereinigung abgelehnt' if (-l $path);
    if (!-e $path) {
        delete($FHEMCMS_MAGIC_MEDIA_CLEANUP{$key});
        return undef;
    }
    return 'Magic-Hintergrund ist keine regulaere Datei; Bereinigung abgelehnt' if (!-f $path);
    return 'Magic-Hintergrund ist zu gross; Bereinigung abgelehnt' if (-s $path > $FHEMCMS_MAX_MEDIA_BYTES);
    open(my $in, '<:raw', $path) or return "Magic-Hintergrund konnte nicht geprueft werden: $!";
    local $/;
    my $bytes = <$in>;
    my $closed = close($in);
    return "Magic-Hintergrund konnte nicht geprueft werden: $!" if (!$closed);
    return 'Magic-Hintergrund wurde seit dem Upload veraendert; bleibt erhalten'
        if (sha256_hex($bytes // '') ne $pending->{digest});

    my $usage = eval { FHEMCMS_AssetUsage($name, {image => 1, file => $file}) };
    if ($@) {
        my $reason = "$@";
        $reason =~ s/[\x00-\x1f\x7f]/ /g;
        return "Magic-Hintergrund konnte nicht sicher als unbenutzt bestaetigt werden: "
            . substr($reason, 0, 200);
    }
    if (@{$usage}) {
        delete($FHEMCMS_MAGIC_MEDIA_CLEANUP{$key});
        return undef;
    }
    return "Magic-Hintergrund konnte nicht entfernt werden: $!" if (!unlink($path));
    delete($FHEMCMS_MAGIC_MEDIA_CLEANUP{$key});
    return undef;
}

sub FHEMCMS_ReleaseMagicMedia {
    my ($name, $relative, $token) = @_;
    return 'Ungueltiger Medienpfad' if (!defined($relative) || ref($relative));
    my ($file) = $relative =~ m{\Amedia/([0-9a-f]{32}\.(?:png|jpg|gif))\z};
    return 'Ungueltiger Medienpfad' if (!defined($file));
    return 'Ungueltige Bereinigungskennung'
        if (!defined($token) || ref($token) || $token !~ /\A[0-9a-f]{32}\z/);
    my $key = "$name\0$file";
    FHEMCMS_PruneMagicMediaCleanup(time());
    my $entry = $FHEMCMS_MAGIC_MEDIA_CLEANUP{$key};
    return undef if (!$entry || !exists($entry->{leases}{$token}));
    delete($entry->{leases}{$token});
    delete($FHEMCMS_MAGIC_MEDIA_CLEANUP{$key}) if (!keys(%{$entry->{leases}}));
    return undef;
}

# Verlauf aus DbLog oder FileLog (wie TemperatureCollector); Zeitraum, Punktezahl und gelesene Zeilen sind begrenzt.
our %FHEMCMS_HISTORY_CACHE;
our %FHEMCMS_HISTORY_JOBS;
our $FHEMCMS_HISTORY_JOB_SEQUENCE = 0;
our $FHEMCMS_HISTORY_CACHE_SECONDS = 30;
our $FHEMCMS_HISTORY_JOB_TIMEOUT = 20;
our $FHEMCMS_HISTORY_MAX_WORKERS = 4;
our $FHEMCMS_HISTORY_MAX_PENDING = 32;
our $FHEMCMS_HISTORY_MAX_POINTS = 400;
our $FHEMCMS_HISTORY_MAX_LINES = 2000000;
our $FHEMCMS_HISTORY_MAX_ROWS = 500000;
my %FHEMCMS_HISTORY_HOURS = ('24h' => 24, '7d' => 168, '30d' => 720, '365d' => 8760);
my %FHEMCMS_HISTORY_STEPS = (auto => 0, raw => 0, '15m' => 15, '1h' => 60, '1d' => 1440,
    '1w' => 10080, '1mo' => 43200, '1y' => 525600);
my @FHEMCMS_HISTORY_NICE_STEPS = (1, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 10080, 43200, 525600);

sub FHEMCMS_HistoryBounds {
    my ($range, $now) = @_;
    return () if (!defined($range) || ref($range));
    if (exists($FHEMCMS_HISTORY_HOURS{$range})) {
        return ($now - $FHEMCMS_HISTORY_HOURS{$range} * 3600, $now);
    }
    return () if ($range !~ /\A(\d{1,10})_(\d{1,10})\z/);
    my ($from, $to) = ($1 + 0, $2 + 0);
    return () if ($to <= $from || $to > 4102444800);
    my ($second, $minute, $hour, $day, $month, $year) = gmtime($from);
    $year += 1910;
    $day = 28 if ($month == 1 && $day == 29
        && ($year % 4 != 0 || ($year % 100 == 0 && $year % 400 != 0)));
    my $limit = Time::Local::timegm($second, $minute, $hour, $day, $month, $year);
    return () if ($to > $limit + 3600);
    return ($from, $to);
}

sub FHEMCMS_HistoryBucket {
    my ($timestamp, $granularity, $step) = @_;
    return strftime('%G-%V', localtime($timestamp)) if ($granularity eq '1w');
    return strftime('%Y-%m', localtime($timestamp)) if ($granularity eq '1mo');
    return strftime('%Y', localtime($timestamp)) if ($granularity eq '1y');
    return int($timestamp / ($step * 60));
}

sub FHEMCMS_LogDevices {
    my ($cmsName, $type, $attribute) = @_;
    my $configured = $main::attr{$cmsName}{$attribute} // '';
    if ($configured ne '') {
        my $def = $main::defs{$configured};
        return (ref($def) eq 'HASH' && ($def->{TYPE} // '') eq $type) ? ($def) : ();
    }
    return grep { ref($_) eq 'HASH' && ($_->{TYPE} // '') eq $type }
        map { $main::defs{$_} } sort keys %main::defs;
}

sub FHEMCMS_FileLogMatches {
    my ($fileLog, $device, $reading) = @_;
    my $regexp = $fileLog->{REGEXP};
    return 0 if (!defined($regexp));
    return eval { "$device:$reading: 0" =~ /\A(?:$regexp)\z/ } ? 1 : 0;
}

sub FHEMCMS_FileLogFiles {
    my ($fileLog, $from, $to) = @_;
    return () if (!defined($fileLog->{logfile}));
    my $logdir = ($main::attr{global} && $main::attr{global}{logdir}) || './log';
    my %files;
    for (my $day = $from - ($from % 86400); $day <= $to + 86400; $day += 86400) {
        my $file = $fileLog->{logfile};
        $file =~ s/%L/$logdir/g;
        $file = strftime($file, localtime($day));
        my @candidates = ($file, "$file.gz");
        my $archive = $main::attr{$fileLog->{NAME}}{archivedir} // '';
        if ($archive ne '' && $archive !~ /[%\x00-\x1f\x7f]/) {
            my $archived = File::Spec->catfile($archive, File::Basename::basename($file));
            push(@candidates, $archived, "$archived.gz");
        }
        for my $candidate (@candidates) {
            $files{$candidate} = $day if (!-l $candidate && -f $candidate && -r $candidate);
        }
    }
    return sort { $files{$a} <=> $files{$b} || $a cmp $b } keys %files;
}

# Liest passende FileLog-Zeilen; $onLine erhaelt (epoch, reading, value).
sub FHEMCMS_ScanFileLog {
    my ($fileLog, $device, $from, $to, $onLine, $newestFirst) = @_;
    my $lines = 0;
    my $truncated = 0;
    my @files = FHEMCMS_FileLogFiles($fileLog, $from, $to);
    @files = reverse(@files) if ($newestFirst);
    FILE: for my $file (@files) {
        my $fh;
        if ($file =~ /\.gz\z/) {
            $fh = IO::Uncompress::Gunzip->new($file, MultiStream => 1, Strict => 1, Transparent => 0);
            return (0, 'FileLog-Archiv konnte nicht gelesen werden') if (!$fh);
        } else {
            open($fh, '<', $file) or return (0, 'FileLog-Datei konnte nicht gelesen werden');
        }
        while (my $line = <$fh>) {
            if (++$lines > $FHEMCMS_HISTORY_MAX_LINES) {
                $truncated = 1;
                close($fh) or return (0, 'FileLog-Datei konnte nicht geschlossen werden');
                last FILE;
            }
            next if (index($line, " $device ") < 0);
            next if ($line !~ /\A(\d{4})-(\d{2})-(\d{2})_(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?\s+\Q$device\E\s+([A-Za-z0-9_.-]+):\s*([^\r\n]+)/);
            my $epoch = eval { Time::Local::timelocal($6, $5, $4, $3, $2 - 1, $1) };
            next if (!defined($epoch) || $epoch < $from || $epoch > $to);
            my $value = $8;
            $value =~ s/\s+\z//;
            $onLine->($epoch, $7, $value);
        }
        return (0, 'FileLog-Datei konnte nicht gelesen werden') if ($file =~ /\.gz\z/ && $fh->error());
        close($fh) or return (0, 'FileLog-Datei konnte nicht geschlossen werden');
    }
    return ($truncated, undef);
}

sub FHEMCMS_DbLogCall {
    my ($dbLog, @args) = @_;
    return (undef, 'DbLog ist nicht verfuegbar') if (!defined(&DbLog_Get));
    # DbLog's universal handle may have been inherited from the FHEM parent by BlockingCall.
    # Let DbLog open a separate connection instead of sharing its socket between processes.
    local $dbLog->{DBHU};
    local $@;
    my @result = eval { DbLog_Get($dbLog, $dbLog->{NAME}, '-', @args) };
    return (undef, 'DbLog-Abfrage fehlgeschlagen') if ($@);
    return (\@result, undef);
}

sub FHEMCMS_ReadingNumber {
    my ($value) = @_;
    return undef if (!defined($value) || $value !~ /\A\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/);
    my $number = $1 + 0;
    return POSIX::isfinite($number) ? $number : undef;
}

sub FHEMCMS_HistoryUnit {
    my ($unit) = @_;
    return undef if (!defined($unit) || ref($unit));
    $unit =~ s/\A\s+|\s+\z//g;
    my %allowed = map { $_ => 1 } ('%', 'W', 'kW', 'Wh', 'kWh', 'C', '°C', 'V', 'mV', 'A', 'mA', 'hPa', 'bar', 'mm', 'km/h', 'min', 's');
    return $allowed{$unit} ? $unit : undef;
}

sub FHEMCMS_ReadingUnit {
    my ($value) = @_;
    return undef if (!defined($value) || ref($value)
        || $value !~ /\A\s*[-+]?[0-9]+(?:\.[0-9]+)?(?:[eE][-+]?[0-9]+)?\s+(.+?)\s*\z/);
    return FHEMCMS_HistoryUnit($1);
}

# Liefert die Quelle fuer ein Device/Reading: ('dblog', $hash), ('filelog', $hash) oder (undef, Fehlertext).
sub FHEMCMS_HistorySource {
    my ($cmsName, $source, $device, $reading) = @_;
    my $mode = ($source // 'auto') eq 'auto' ? ($main::attr{$cmsName}{historySource} // 'auto') : $source;
    $mode = 'auto' if ($mode !~ /\A(?:auto|dblog|filelog)\z/);
    if ($mode ne 'filelog' && defined(&DbLog_Get)) {
        my ($dbLog) = FHEMCMS_LogDevices($cmsName, 'DbLog', 'dbLog');
        return ('dblog', $dbLog) if ($dbLog);
    }
    return (undef, 'Kein DbLog-Device gefunden') if ($mode eq 'dblog');
    if ($mode ne 'dblog') {
        my ($fileLog) = FHEMCMS_LogDevices($cmsName, 'FileLog', 'fileLog');
        return ('filelog', $fileLog) if ($fileLog);
    }
    return (undef, 'Kein passendes FileLog-Device gefunden');
}

# get <cms> logreadings <device> [auto|dblog|filelog]: Readings, die zu dem Device protokolliert werden.
sub FHEMCMS_LogReadings {
    my ($cmsName, $device, $source, $all) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($device));
    $source //= 'auto';
    return 'Ungueltige Quelle' if ($source !~ /\A(?:auto|dblog|filelog)\z/);
    return 'FHEMWEB-Berechtigungspruefung nicht verfuegbar'
        if (defined($main::FW_chash) && !defined(&Authorized));
    my @allowed;
    if ($all) {
        @allowed = grep { FHEMCMS_ValidName($_)
            && !(($main::defs{$_}{TYPE} // '') eq 'FHEMWEB' && $main::defs{$_}{TEMPORARY})
            && (!defined($main::FW_chash)
                || Authorized($main::FW_chash, 'devicename', $_)) } sort keys %main::defs;
        return 'Zu viele Devices fuer die Cache-Auswahl' if (@allowed > 20000);
    } elsif (defined($main::FW_chash)
        && !Authorized($main::FW_chash, 'devicename', $device)) {
        return 'Zugriff auf Device verweigert';
    }

    my ($dir, $rootError) = FHEMCMS_LogIndexRoot();
    return $rootError if (defined($rootError));
    my $file = File::Spec->catfile($dir, 'log-index.json');
    if (!-e $file && !-l $file) {
        return $main::FHEMCMS_LOG_INDEX_ERROR if (defined($main::FHEMCMS_LOG_INDEX_ERROR) && !$main::FHEMCMS_LOG_INDEX_JOB);
        my $startError = $main::FHEMCMS_LOG_INDEX_JOB ? undef : FHEMCMS_LogIndexStart();
        return $startError if (defined($startError));
        return FHEMCMS_HistoryPending();
    }

    my $mode = $source eq 'auto' ? ($main::attr{$cmsName}{historySource} // 'auto') : $source;
    $mode = 'auto' if ($mode !~ /\A(?:auto|dblog|filelog)\z/);
    my @dbLogs = $mode ne 'filelog' && defined(&DbLog_Get)
        ? FHEMCMS_LogDevices($cmsName, 'DbLog', 'dbLog') : ();
    my @fileLogs = $mode ne 'dblog' ? FHEMCMS_LogDevices($cmsName, 'FileLog', 'fileLog') : ();
    return 'Kein DbLog-Device gefunden' if ($mode eq 'dblog' && !@dbLogs);
    return 'Kein DbLog- oder FileLog-Device gefunden' if (!@dbLogs && !@fileLogs);

    my $operation = $all ? 'logdevices' : 'logreadings';
    my $key = join("\0", $operation, $cmsName, $device, $source, $mode,
        $all ? sha256_hex(join("\0", @allowed)) : '',
        join(':', (stat($file))[0, 1, 7, 9]),
        join(',', map { $_->{NAME} // '' } @dbLogs),
        join(',', map { $_->{NAME} // '' } @fileLogs));
    return FHEMCMS_QueueHistoryJob($key, {
        operation => $operation, cmsName => $cmsName, device => $device, source => $source,
        ($all ? (allowed => \@allowed) : ()),
    });
}

sub FHEMCMS_LogReadingsData {
    my ($cmsName, $device, $source) = @_;
    my $mode = $source eq 'auto' ? ($main::attr{$cmsName}{historySource} // 'auto') : $source;
    $mode = 'auto' if ($mode !~ /\A(?:auto|dblog|filelog)\z/);
    my $json = JSON::PP->new->utf8->canonical;
    my $dbError;

    if ($mode ne 'filelog' && defined(&DbLog_Get)) {
        my ($dbLog) = FHEMCMS_LogDevices($cmsName, 'DbLog', 'dbLog');
        if ($dbLog) {
            my ($result, $error) = FHEMCMS_DbLogCall($dbLog, 'webchart', '2000-01-01_00:00:00', '2099-12-31_23:59:59',
                $device, 'getreadings');
            if (!$error) {
                my $data = eval { JSON::PP::decode_json(join('', grep { defined($_) && !ref($_) } @{$result})) };
                if (ref($data) eq 'HASH' && ref($data->{data}) eq 'ARRAY') {
                    my @readings = sort grep { defined($_) && /\A[A-Za-z0-9_.-]{1,128}\z/ }
                        map { ref($_) eq 'HASH' ? $_->{READING} : undef } @{$data->{data}};
                    return $json->encode({source => 'dblog', readings => \@readings}) if (@readings);
                    return $json->encode({source => 'dblog', readings => []}) if ($mode eq 'dblog');
                    $dbError = 'DbLog enthaelt keine Readings fuer dieses Device';
                } else {
                    $dbError = 'DbLog lieferte eine ungueltige Reading-Liste';
                }
            } else {
                $dbError = $error;
            }
        } elsif ($mode eq 'dblog') {
            return 'Kein DbLog-Device gefunden';
        }
    } elsif ($mode eq 'dblog') {
        return 'DbLog ist nicht verfuegbar';
    }

    my (%seen, $any, $truncated);
    my $now = time();
    for my $fileLog ($mode ne 'dblog' ? FHEMCMS_LogDevices($cmsName, 'FileLog', 'fileLog') : ()) {
        $any = 1;
        my ($limited, $scanError) = FHEMCMS_ScanFileLog($fileLog, $device, $now - 3653 * 86400, $now,
            sub { $seen{$_[1]} = 1 if (length($_[1]) <= 128); }, 1);
        return $scanError if ($scanError);
        $truncated ||= $limited;
    }
    return $json->encode({source => 'dblog', readings => []})
        if (!$any && $dbError && $dbError eq 'DbLog enthaelt keine Readings fuer dieses Device');
    return $dbError if (!$any && defined($dbError));
    return 'Kein DbLog- oder FileLog-Device gefunden' if (!$any);
    return $dbError if (!keys(%seen) && defined($dbError)
        && $dbError ne 'DbLog enthaelt keine Readings fuer dieses Device');
    return $json->encode({source => 'filelog', readings => [sort keys %seen],
        truncated => ($truncated ? JSON::PP::true : JSON::PP::false)});
}

sub FHEMCMS_HistoryRows {
    my ($cmsName, $kind, $logHash, $device, $reading, $from, $to) = @_;
    my (@rows, $truncated);
    if ($kind eq 'filelog') {
        my $rowLimitReached = 0;
        my $scanError;
        ($truncated, $scanError) = FHEMCMS_ScanFileLog($logHash, $device, $from, $to, sub {
            return if ($_[1] ne $reading);
            my $number = FHEMCMS_ReadingNumber($_[2]);
            return if (!defined($number));
            if (@rows >= $FHEMCMS_HISTORY_MAX_ROWS) {
                $rowLimitReached = 1;
                return;
            }
            my $unit = FHEMCMS_ReadingUnit($_[2]);
            push(@rows, defined($unit) ? [$_[0], $number, $unit] : [$_[0], $number]);
        });
        return (undef, 0, $scanError) if ($scanError);
        $truncated ||= $rowLimitReached;
        return (\@rows, $truncated, undef);
    }
    my ($result, $error) = FHEMCMS_DbLogCall($logHash, 'array',
        strftime('%Y-%m-%d_%H:%M:%S', localtime($from)), strftime('%Y-%m-%d_%H:%M:%S', localtime($to)),
        "$device:$reading");
    return (undef, 0, $error) if ($error);
    for my $row (@{$result}) {
        next if (ref($row) ne 'HASH' || ($row->{tstamp} // '') !~ /\A(\d{4})-(\d{2})-(\d{2})[_ ](\d{2}):(\d{2}):(\d{2})/);
        my $epoch = eval { Time::Local::timelocal($6, $5, $4, $3, $2 - 1, $1) };
        my $number = FHEMCMS_ReadingNumber($row->{value});
        next if (!defined($epoch) || !defined($number));
        if (@rows >= $FHEMCMS_HISTORY_MAX_ROWS) {
            $truncated = 1;
            last;
        }
        my $unit = FHEMCMS_HistoryUnit($row->{unit} // $row->{UNIT}) // FHEMCMS_ReadingUnit($row->{value});
        push(@rows, defined($unit) ? [$epoch, $number, $unit] : [$epoch, $number]);
    }
    return (\@rows, $truncated, undef);
}

sub FHEMCMS_HistoryData {
    my ($cmsName, $kind, $logHash, $device, $reading, $range, $granularity) = @_;
    my ($from, $to) = FHEMCMS_HistoryBounds($range, time());
    return (undef, 'Ungueltiger Zeitraum') if (!defined($from));
    my $hours = ($to - $from) / 3600;
    my ($rows, $truncated, $error) = FHEMCMS_HistoryRows($cmsName, $kind, $logHash, $device, $reading, $from, $to);
    return (undef, $error) if ($error);

    my @rows = sort { $a->[0] <=> $b->[0] } @{$rows};
    my $summary;
    if (@rows) {
        my $average = 0;
        my ($min, $max) = ($rows[0][1], $rows[0][1]);
        $average += $_->[1] / @rows for (@rows);
        for my $row (@rows) {
            $min = $row->[1] if ($row->[1] < $min);
            $max = $row->[1] if ($row->[1] > $max);
        }
        $summary = {last => $rows[-1][1], average => $average, min => $min, max => $max};
    }
    my $minStep = 1;
    for my $candidate (@FHEMCMS_HISTORY_NICE_STEPS) {
        $minStep = $candidate;
        last if ($hours * 60 / $candidate <= $FHEMCMS_HISTORY_MAX_POINTS);
    }
    my $step = $FHEMCMS_HISTORY_STEPS{$granularity};
    $step = 0 if ($granularity eq 'raw' && @rows <= $FHEMCMS_HISTORY_MAX_POINTS);
    $step = $minStep if ($granularity eq 'auto' || ($step > 0 && $step < $minStep
        && $granularity !~ /\A(?:1w|1mo|1y)\z/)
        || ($granularity eq 'raw' && @rows > $FHEMCMS_HISTORY_MAX_POINTS));

    my @points;
    if ($step == 0) {
        @points = map { [$_->[0], $_->[1], $_->[1], $_->[1]] } @rows;
    } else {
        my %buckets;
        my @order;
        for my $row (@rows) {
            my $id = FHEMCMS_HistoryBucket($row->[0], $granularity, $step);
            my $bucket = $buckets{$id};
            if (!$bucket) {
                $bucket = $buckets{$id} = {count => 0, time => 0, sum => 0, min => $row->[1], max => $row->[1]};
                push(@order, $id);
            }
            $bucket->{count}++;
            $bucket->{time} += $row->[0];
            $bucket->{sum} += $row->[1];
            $bucket->{min} = $row->[1] if ($row->[1] < $bucket->{min});
            $bucket->{max} = $row->[1] if ($row->[1] > $bucket->{max});
        }
        @points = map {
            my $bucket = $buckets{$_};
            [int($bucket->{time} / $bucket->{count}), $bucket->{sum} / $bucket->{count}, $bucket->{min}, $bucket->{max}]
        } @order;
    }
    for my $point (@points) {
        $_ = sprintf('%.4f', $_) + 0 for (@{$point}[1 .. 3]);
    }

    my %units = map { $_->[2] => 1 } grep { defined($_->[2]) } @rows;
    return (JSON::PP->new->utf8->canonical->encode({
        source => $kind, from => $from, to => $to, step => $step, rows => scalar(@rows),
        truncated => ($truncated ? JSON::PP::true : JSON::PP::false), points => \@points,
        summary => $summary, (keys(%units) == 1 ? (unit => (keys %units)[0]) : ()),
    }), undef);
}

sub FHEMCMS_HistoryPending {
    return JSON::PP->new->utf8->canonical->encode({status => 'pending'});
}

sub FHEMCMS_SystemLogs {
    my ($cmsName) = @_;
    return 'Ungueltiges CMS-Device' if (!FHEMCMS_ValidName($cmsName));
    return 'Device-Berechtigungen konnten nicht geprueft werden'
        if (defined($main::FW_chash) && !defined(&Authorized));
    my @logs;
    for my $name (sort keys %main::defs) {
        next if (!FHEMCMS_ValidName($name));
        next if (defined($main::FW_chash) && !Authorized($main::FW_chash, 'devicename', $name));
        my $device = $main::defs{$name};
        next if (ref($device) ne 'HASH'
            || (($device->{TYPE} // '') ne 'FileLog' && $name ne 'global'));
        push(@logs, {name => $name, type => $name eq 'global' ? 'FHEM' : 'FileLog',
            path => $device->{currentlogfile} // ''});
        return 'Zu viele Logdateien fuer die Statusabfrage' if (@logs > 100);
    }
    my $key = sha256_hex(JSON::PP->new->utf8->canonical->encode([$cmsName, 'systemlogs', \@logs]));
    return FHEMCMS_QueueHistoryJob($key, {
        operation => 'systemlogs', cmsName => $cmsName, device => $cmsName, logs => \@logs,
    });
}

sub FHEMCMS_SystemLogSizes {
    my ($logs) = @_;
    return (undef, 'Ungueltige Logdateiliste') if (ref($logs) ne 'ARRAY' || @{$logs} > 100);
    my @items;
    for my $log (@{$logs}) {
        return (undef, 'Ungueltige Logquelle') if (ref($log) ne 'HASH'
            || !FHEMCMS_ValidName($log->{name}) || ($log->{type} // '') !~ /\A(?:FileLog|FHEM)\z/);
        my $item = {name => $log->{name}, type => $log->{type}};
        my $path = $log->{path};
        if (!defined($path) || ref($path) || $path eq '' || length($path) > 4096
            || $path =~ /[\x00-\x1f\x7f]/) {
            $item->{error} = 'Keine gueltige aktuelle Logdatei verfuegbar';
        } else {
            my $absolute = File::Spec->rel2abs($path);
            my @parts = File::Spec->splitdir($absolute);
            my $cursor = File::Spec->rootdir();
            my $unsafe = 0;
            for my $part (@parts) {
                next if ($part eq '' || $part eq '.');
                if ($part eq '..') { $unsafe = 1; last; }
                $cursor = File::Spec->catdir($cursor, $part);
                if (-l $cursor) { $unsafe = 1; last; }
            }
            my @stat = $unsafe ? () : lstat($absolute);
            if ($unsafe) {
                $item->{error} = 'Logpfad mit Symlink oder Elternverweis wird nicht vermessen';
            } elsif (!@stat || !-f _ || !-r $absolute) {
                $item->{error} = 'Logdatei fehlt, ist nicht regulaer oder nicht lesbar';
            } else {
                $item->{bytes} = 0 + $stat[7];
                $item->{modifiedAt} = 0 + $stat[9];
            }
        }
        push(@items, $item);
    }
    return (JSON::PP->new->utf8->canonical->encode({
        checkedAt => CORE::time(), items => \@items,
    }), undef);
}

sub FHEMCMS_QueueHistoryJob {
    my ($key, $request) = @_;
    my $cached = $FHEMCMS_HISTORY_CACHE{$key};
    return $cached->{json} if ($cached && time() - $cached->{time} < $FHEMCMS_HISTORY_CACHE_SECONDS);
    delete($FHEMCMS_HISTORY_CACHE{$key}) if ($cached);
    return FHEMCMS_HistoryPending() if (exists($FHEMCMS_HISTORY_JOBS{$key}));
    return 'Zu viele Verlaufabfragen gleichzeitig; bitte erneut versuchen'
        if (scalar(keys(%FHEMCMS_HISTORY_JOBS)) >= $FHEMCMS_HISTORY_MAX_PENDING);
    return 'Asynchrone Verlaufsabfragen sind nicht verfuegbar' if (!defined(&BlockingCall));

    $request->{key} = $key;
    $request->{token} = sha256_hex(join("\0", $key, $$, ++$FHEMCMS_HISTORY_JOB_SEQUENCE, Time::HiRes::time()));
    $FHEMCMS_HISTORY_JOBS{$key} = {
        status => 'queued',
        queuedAt => Time::HiRes::time(),
        request => $request,
    };
    FHEMCMS_StartQueuedHistoryJobs();
    return $FHEMCMS_HISTORY_CACHE{$key}{json} if (exists($FHEMCMS_HISTORY_CACHE{$key}));
    return FHEMCMS_HistoryPending();
}

sub FHEMCMS_HistoryJobDescription {
    my ($request) = @_;
    return 'Loggroessen-Abfrage' if (($request->{operation} // '') eq 'systemlogs');
    return 'Reading-Erkennung' if (($request->{operation} // 'history') =~ /\A(?:log(?:readings|devices)|cachecontents)\z/);
    return (($request->{kind} // '') eq 'filelog' ? 'FileLog-Verlauf' : 'DbLog-Verlauf');
}

sub FHEMCMS_StartQueuedHistoryJobs {
    return if (!defined(&BlockingCall));

    my $running = scalar grep { $_->{status} eq 'running' } values %FHEMCMS_HISTORY_JOBS;
    for my $key (sort {
        $FHEMCMS_HISTORY_JOBS{$a}{queuedAt} <=> $FHEMCMS_HISTORY_JOBS{$b}{queuedAt}
            || $a cmp $b
    } grep { $FHEMCMS_HISTORY_JOBS{$_}{status} eq 'queued' } keys %FHEMCMS_HISTORY_JOBS) {
        last if ($running >= $FHEMCMS_HISTORY_MAX_WORKERS);
        my $job = $FHEMCMS_HISTORY_JOBS{$key};
        my $arg = encode_base64(JSON::PP->new->utf8->canonical->encode($job->{request}), '');
        my $started = BlockingCall('FHEMCMS_HistoryWorker', $arg, 'FHEMCMS_HistoryDone',
            $FHEMCMS_HISTORY_JOB_TIMEOUT, 'FHEMCMS_HistoryAbort', $arg);
        if (ref($started) ne 'HASH' || !defined($started->{pid}) || $started->{pid} !~ /\A-?\d+\z/) {
            delete($FHEMCMS_HISTORY_JOBS{$key});
            my $description = FHEMCMS_HistoryJobDescription($job->{request});
            $FHEMCMS_HISTORY_CACHE{$key} = {time => time(), json => "$description konnte nicht gestartet werden"};
            Log3($job->{request}{cmsName}, 2, "FHEMCMS ($job->{request}{cmsName}): $description konnte nicht gestartet werden");
            next;
        }
        $job->{status} = 'running';
        $running++;
    }
}

sub FHEMCMS_HistoryWorker {
    my ($arg) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($arg // '')) };
    return '' if ($@ || ref($request) ne 'HASH');
    my $operation = $request->{operation} // 'history';
    return '' if (!FHEMCMS_ValidName($request->{cmsName}) || !FHEMCMS_ValidName($request->{device})
        || !defined($request->{key}) || ref($request->{key})
        || !defined($request->{token}) || ref($request->{token})
        || ($operation ne 'history' && $operation ne 'logreadings' && $operation ne 'logdevices'
            && $operation ne 'cachecontents' && $operation ne 'systemlogs'));

    my ($json, $error);
    if ($operation eq 'systemlogs') {
        ($json, $error) = FHEMCMS_SystemLogSizes($request->{logs});
    } elsif ($operation eq 'cachecontents') {
        my $result = FHEMCMS_LogIndexContents($request->{allowed}, $request->{offset});
        my $decoded = eval { JSON::PP->new->utf8->decode($result // '') };
        if (!$@ && ref($decoded) eq 'HASH' && ref($decoded->{items}) eq 'ARRAY') {
            $json = $result;
        } else {
            $error = defined($result) && !ref($result) ? $result : 'Cache-Inhalt konnte nicht gelesen werden';
        }
    } elsif ($operation eq 'logreadings' || $operation eq 'logdevices') {
        return '' if (($request->{source} // '') !~ /\A(?:auto|dblog|filelog)\z/);
        my $result = $operation eq 'logdevices'
            ? FHEMCMS_LogIndexDevices($request->{cmsName}, $request->{source}, $request->{allowed})
            : FHEMCMS_LogIndexReadings($request->{cmsName}, $request->{device}, $request->{source});
        my $decoded = eval { JSON::PP->new->utf8->decode($result // '') };
        if (!$@ && ref($decoded) eq 'HASH'
            && ($operation eq 'logdevices' ? ref($decoded->{devices}) eq 'ARRAY'
                : (($decoded->{source} // '') =~ /\A(?:dblog|filelog|mixed)\z/
                    && ref($decoded->{readings}) eq 'ARRAY'))) {
            $json = $result;
        } else {
            $error = defined($result) && !ref($result) ? $result : 'Reading-Liste konnte nicht gelesen werden';
        }
    } else {
        return '' if (!FHEMCMS_ValidName($request->{logdevice})
            || ($request->{kind} // '') !~ /\A(?:dblog|filelog)\z/
            || !defined($request->{reading}) || $request->{reading} !~ /\A[A-Za-z0-9_.-]{1,128}\z/
            || !scalar(FHEMCMS_HistoryBounds($request->{range}, time()))
            || !exists($FHEMCMS_HISTORY_STEPS{$request->{granularity} // ''})
            || ($request->{source} // '') !~ /\A(?:auto|dblog|filelog)\z/
            || ($request->{mode} // '') !~ /\A(?:auto|dblog|filelog)\z/
            || ($request->{source} ne 'auto' && $request->{source} ne $request->{kind}));
        my $logHash = $main::defs{$request->{logdevice}};
        my $expectedType = $request->{kind} eq 'dblog' ? 'DbLog' : 'FileLog';
        if (ref($logHash) ne 'HASH' || ($logHash->{TYPE} // '') ne $expectedType) {
            $error = "Kein $expectedType-Device gefunden";
        } else {
            my $ok = eval {
                if ($request->{kind} eq 'filelog') {
                    for my $fileLog (FHEMCMS_LogDevices($request->{cmsName}, 'FileLog', 'fileLog')) {
                        ($json, $error) = FHEMCMS_HistoryData($request->{cmsName}, 'filelog', $fileLog,
                            $request->{device}, $request->{reading}, $request->{range}, $request->{granularity});
                        last if (defined($error));
                        my $data = JSON::PP->new->utf8->decode($json);
                        last if ($data->{truncated} || $data->{rows});
                    }
                } else {
                    ($json, $error) = FHEMCMS_HistoryData($request->{cmsName}, $request->{kind}, $logHash,
                        $request->{device}, $request->{reading}, $request->{range}, $request->{granularity});
                }
                if (!defined($error) && $request->{source} eq 'auto'
                    && $request->{kind} eq 'dblog' && $request->{mode} eq 'auto') {
                    my $data = JSON::PP->new->utf8->decode($json);
                    if (!$data->{truncated} && !$data->{rows}) {
                        for my $fileLog (FHEMCMS_LogDevices($request->{cmsName}, 'FileLog', 'fileLog')) {
                            ($json, $error) = FHEMCMS_HistoryData($request->{cmsName}, 'filelog', $fileLog,
                                $request->{device}, $request->{reading}, $request->{range}, $request->{granularity});
                            last if (defined($error));
                            my $fileData = JSON::PP->new->utf8->decode($json);
                            last if ($fileData->{truncated} || $fileData->{rows});
                        }
                    }
                }
                1;
            };
            $error = 'Verlaufsabfrage fehlgeschlagen' if (!$ok);
        }
    }

    return encode_base64(JSON::PP->new->utf8->canonical->encode({
        key => $request->{key}, token => $request->{token}, json => $json, error => $error,
    }), '');
}

sub FHEMCMS_HistoryDone {
    my ($result) = @_;
    my $payload = eval { JSON::PP->new->utf8->decode(decode_base64($result // '')) };
    return if ($@ || ref($payload) ne 'HASH' || !defined($payload->{key}) || ref($payload->{key})
        || !defined($payload->{token}) || ref($payload->{token}));
    my $job = $FHEMCMS_HISTORY_JOBS{$payload->{key}};
    return if (!$job || $job->{request}{token} ne $payload->{token});

    delete($FHEMCMS_HISTORY_JOBS{$payload->{key}});
    my $response = defined($payload->{error}) && !ref($payload->{error})
        ? $payload->{error}
        : defined($payload->{json}) && !ref($payload->{json})
            ? $payload->{json}
            : 'Hintergrundabfrage fehlgeschlagen';
    $FHEMCMS_HISTORY_CACHE{$payload->{key}} = {time => time(), json => $response};
    if (($job->{request}{operation} // '') =~ /\Alog(?:readings|devices)\z/
        && ($response =~ /Logquellen-Konfiguration wurde geaendert/ || $response =~ /fehlt im Cache/)
        && !$main::FHEMCMS_LOG_INDEX_JOB) {
        my $error = FHEMCMS_LogIndexStart();
        Log3('FHEMCMS', 2, "FHEMCMS: $error") if (defined($error));
    }
    if (defined($payload->{error}) && !ref($payload->{error}) && $payload->{error} ne '') {
        my $description = FHEMCMS_HistoryJobDescription($job->{request});
        Log3($job->{request}{cmsName}, 2, "FHEMCMS ($job->{request}{cmsName}): $description fehlgeschlagen");
    }
    %FHEMCMS_HISTORY_CACHE = () if (keys(%FHEMCMS_HISTORY_CACHE) > 50);
    FHEMCMS_StartQueuedHistoryJobs();
}

sub FHEMCMS_HistoryAbort {
    my ($arg) = @_;
    my $request = eval { JSON::PP->new->utf8->decode(decode_base64($arg // '')) };
    return if ($@ || ref($request) ne 'HASH' || !defined($request->{key}) || ref($request->{key})
        || !defined($request->{token}) || ref($request->{token}));
    my $job = $FHEMCMS_HISTORY_JOBS{$request->{key}};
    return if (!$job || $job->{request}{token} ne $request->{token});

    delete($FHEMCMS_HISTORY_JOBS{$request->{key}});
    my $description = FHEMCMS_HistoryJobDescription($request);
    $FHEMCMS_HISTORY_CACHE{$request->{key}} = {
        time => time(), json => "$description hat das Zeitlimit ueberschritten",
    };
    Log3($request->{cmsName}, 2, "FHEMCMS ($request->{cmsName}): $description hat das Zeitlimit ueberschritten");
    FHEMCMS_StartQueuedHistoryJobs();
}

# get <cms> history <device> <reading> <24h|7d|30d|365d> <auto|raw|15m|1h|1d> [auto|dblog|filelog]
sub FHEMCMS_History {
    my ($cmsName, $device, $reading, $range, $granularity, $source) = @_;
    return 'Ungueltiges Device' if (!FHEMCMS_ValidName($device));
    return 'Ungueltiges Reading' if (!defined($reading) || $reading !~ /\A[A-Za-z0-9_.-]{1,128}\z/);
    $range //= '24h';
    $granularity //= 'auto';
    $source //= 'auto';
    return 'Ungueltiger Zeitraum' if (!scalar(FHEMCMS_HistoryBounds($range, time())));
    return 'Ungueltige Granularitaet' if (!exists($FHEMCMS_HISTORY_STEPS{$granularity}));
    return 'Ungueltige Quelle' if ($source !~ /\A(?:auto|dblog|filelog)\z/);

    my ($kind, $logHash) = FHEMCMS_HistorySource($cmsName, $source, $device, $reading);
    return $logHash if (!$kind);
    my $mode = $source eq 'auto' ? ($main::attr{$cmsName}{historySource} // 'auto') : $source;
    $mode = 'auto' if ($mode !~ /\A(?:auto|dblog|filelog)\z/);
    my $key = join("\0", $cmsName, $device, $reading, $range, $granularity, $source,
        $mode, $kind, $logHash->{NAME} // '');
    return FHEMCMS_QueueHistoryJob($key, {
        operation => 'history', cmsName => $cmsName, kind => $kind, logdevice => $logHash->{NAME},
        device => $device, reading => $reading, range => $range, granularity => $granularity,
        source => $source, mode => $mode,
    });
}

sub FHEMCMS_ParseConfig {
    my ($text) = @_;
    return (undef, 'Konfiguration ist zu gross') if (length($text) > $FHEMCMS_MAX_CONFIG_BYTES);
    my $config = eval { JSON::PP->new->utf8->decode($text) };
    return (undef, 'Konfiguration ist kein gueltiges JSON') if (!defined($config));
    $config = FHEMCMS_MigrateConfig($config);
    my $error = FHEMCMS_ValidateConfig($config);
    return (undef, $error) if (defined($error));
    return ($config, undef);
}

sub FHEMCMS_ReadLayoutFormat {
    my ($dataDir) = @_;
    return (undef, FHEMCMS_UpgradePending($dataDir)) if (FHEMCMS_UpgradePending($dataDir));
    my $path = File::Spec->catfile($dataDir, 'config.json');
    return (undef, 'Live-Konfiguration darf kein Symlink sein') if (-l $path);
    my ($bytes, $readError) = FHEMCMS_ReadFile($path);
    return (undef, $readError) if (defined($readError));
    my $raw = eval { JSON::PP->new->utf8->decode($bytes) };
    return (undef, 'Live-Konfiguration ist kein gueltiges JSON') if ($@ || ref($raw) ne 'HASH');
    my $version = $raw->{schemaVersion};
    if (defined($version) && !ref($version) && $version =~ /\A0{0,5}[567]\z/) {
        my $error = FHEMCMS_ValidateConfig($raw, 0 + $version);
        return (undef, "Live-Konfiguration ist ungueltig: $error") if (defined($error));
        return (0 + $version, undef);
    }
    my (undef, $error) = FHEMCMS_ParseConfig($bytes);
    return (undef, "Live-Konfiguration ist ungueltig: $error") if (defined($error));
    return (4, undef);
}

# Alte Schreibbefehle duerfen unbekannte Formate nicht ersetzen oder verwerfen.
sub FHEMCMS_LegacyWriteGuard {
    my ($name, $dataDir, $command) = @_;
    return FHEMCMS_UpgradePending($dataDir) if (FHEMCMS_UpgradePending($dataDir));
    for my $entry (['config.json', 'Live-Konfiguration'], ['draft.json', 'Entwurf']) {
        my ($file, $label) = @{$entry};
        my $path = File::Spec->catfile($dataDir, $file);
        next if (!-e $path);
        my ($text, $error) = FHEMCMS_ReadFile($path);
        return "$label kann nicht geprueft werden: $error" if (defined($error));
        my $config = eval { JSON::PP->new->utf8->decode($text) };
        my $decodeFailed = $@ ne '';
        if ($decodeFailed || !defined($config) || ref($config) ne 'HASH') {
            # Wiederherstellen und explizites Verwerfen bleiben bei kaputtem JSON moeglich.
            if ($command eq 'restore' || $command eq 'discard') {
                Log3($name, 3, "FHEMCMS ($name): Format von $label nicht pruefbar; $command wird weiter geprueft");
                next;
            }
            return "$label ist ungueltig: Konfiguration ist kein gueltiges JSON";
        }
        my $version = $config->{schemaVersion};
        return "$label hat eine nicht unterstuetzte schemaVersion; alter Schreibbefehl abgelehnt"
            if (!defined($version) || ref($version) || $version !~ /\A[0-9]{1,6}\z/
                || !($version eq '1' || $version eq '2' || $version eq '3' || $version == 4));
    }
    return undef;
}

# Der Lesevertrag ist getrennt versioniert.
sub FHEMCMS_ReadVersion5State {
    my ($dataDir, $allowFreeform) = @_;
    return (undef, FHEMCMS_UpgradePending($dataDir)) if (FHEMCMS_UpgradePending($dataDir));
    my $rollbackError = FHEMCMS_RecoverWizardRollback($dataDir);
    return (undef, $rollbackError) if (defined($rollbackError));
    my $json = JSON::PP->new->utf8->canonical;
    my @entries;
    for my $file ('config.json', 'draft.json') {
        my $path = File::Spec->catfile($dataDir, $file);
        return (undef, "Symlink fuer $file ist nicht erlaubt") if (-l $path);
        if ($file eq 'draft.json' && !-e $path) {
            push(@entries, undef);
            next;
        }
        my ($bytes, $readError) = FHEMCMS_ReadFile($path);
        return (undef, "$file: $readError") if (defined($readError));
        my $config = eval { $json->decode($bytes) };
        return (undef, "$file: ungueltiges JSON") if ($@ || !defined($config));
        my $schema = $allowFreeform && ref($config) eq 'HASH' && defined($config->{schemaVersion})
            && !ref($config->{schemaVersion}) && $config->{schemaVersion} =~ /\A[67]\z/
            ? 0 + $config->{schemaVersion} : 5;
        my $error = FHEMCMS_ValidateConfig($config, $schema);
        return (undef, "$file: $error") if (defined($error));
        push(@entries, {bytes => $bytes, config => $config});
    }
    my ($live, $draft) = @entries;
    my $token = sha256_hex(length($live->{bytes}) . ':' . $live->{bytes}
        . (defined($draft) ? '1:' . length($draft->{bytes}) . ':' . $draft->{bytes} : '0:'));
    my $identityPath = File::Spec->catfile($dataDir, 'setup-identity');
    return (undef, 'Symlink fuer setup-identity ist nicht erlaubt') if (-l $identityPath);
    my $setupIdentity;
    if (-e $identityPath) {
        my ($identity, $identityError) = FHEMCMS_ReadFile($identityPath);
        return (undef, "setup-identity: $identityError") if (defined($identityError));
        return (undef, 'Ungueltige Einrichtungskennung') if ($identity !~ /\A[0-9a-f]{64}\z/);
        $setupIdentity = $identity;
    } else {
        my @liveStat = stat(File::Spec->catfile($dataDir, 'config.json'));
        return (undef, "Live-Konfiguration konnte nicht identifiziert werden: $!") if (!@liveStat);
        $setupIdentity = sha256_hex(join(':', @liveStat[0, 1, 10]));
    }
    my ($rollback, $rollbackReadError) = FHEMCMS_ReadWizardRollback($dataDir, $token);
    return (undef, $rollbackReadError) if (defined($rollbackReadError));
    return ({live => $live->{config}, draft => defined($draft) ? $draft->{config} : undef,
        token => $token, setupIdentity => $setupIdentity, wizardRollback => $rollback ? JSON::PP::true : JSON::PP::false}, undef);
}

sub FHEMCMS_WizardAtomicWrite {
    my ($path, $bytes) = @_;
    return 'Symlink fuer Wizard-Datei ist nicht erlaubt' if (-l $path);
    my ($out, $tmp);
    eval { ($out, $tmp) = tempfile('.wizard-XXXXXXXX', DIR => File::Basename::dirname($path), UNLINK => 0); 1 }
        or return 'Temporäre Wizard-Datei konnte nicht angelegt werden';
    binmode($out, ':raw');
    my $written = print {$out} $bytes;
    my $permissioned = $written && chmod(0640, $tmp);
    my $synced = $permissioned && $out->sync();
    my $closed = close($out);
    if (!$written || !$synced || !$closed) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Wizard-Datei konnte nicht entfernt werden: $!");
        return "Wizard-Datei konnte nicht geschrieben werden: $reason";
    }
    if (!rename($tmp, $path)) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Wizard-Datei konnte nicht entfernt werden: $!");
        return "Wizard-Datei konnte nicht gespeichert werden: $reason";
    }
    return undef;
}

sub FHEMCMS_WizardTokenFromBytes {
    my ($live, $draft, $draftPresent) = @_;
    return sha256_hex(length($live) . ':' . $live
        . ($draftPresent ? '1:' . length($draft) . ':' . $draft : '0:'));
}

sub FHEMCMS_WizardRawToken {
    my ($dataDir) = @_;
    my $livePath = File::Spec->catfile($dataDir, 'config.json');
    my $draftPath = File::Spec->catfile($dataDir, 'draft.json');
    return (undef, 'Symlink fuer config.json ist nicht erlaubt') if (-l $livePath);
    return (undef, 'Symlink fuer draft.json ist nicht erlaubt') if (-l $draftPath);
    my ($live, $liveError) = FHEMCMS_ReadFile($livePath);
    return (undef, $liveError) if (defined($liveError));
    my $draftPresent = -e $draftPath ? 1 : 0;
    my $draft = '';
    if ($draftPresent) {
        my ($bytes, $draftError) = FHEMCMS_ReadFile($draftPath);
        return (undef, $draftError) if (defined($draftError));
        $draft = $bytes;
    }
    return ({token => FHEMCMS_WizardTokenFromBytes($live, $draft, $draftPresent),
        live => $live, draft => $draft, draftPresent => $draftPresent}, undef);
}

sub FHEMCMS_WizardManifest {
    my ($dataDir, $filename, $actions) = @_;
    my $path = File::Spec->catfile($dataDir, $filename);
    return (undef, undef) if (!-e $path && !-l $path);
    return (undef, "Symlink fuer $filename ist nicht erlaubt") if (-l $path);
    my ($bytes, $readError) = FHEMCMS_ReadFile($path);
    return (undef, $readError) if (defined($readError));
    my $manifest = eval { JSON::PP->new->utf8->decode($bytes) };
    return (undef, "Ungueltiges $filename") if ($@ || ref($manifest) ne 'HASH'
        || join(',', sort keys %{$manifest}) ne 'action,afterToken,beforeToken,draftPresent,generation'
        || !defined($manifest->{action}) || ref($manifest->{action})
        || !$actions->{$manifest->{action}}
        || !defined($manifest->{generation}) || ref($manifest->{generation})
        || $manifest->{generation} !~ /\Awizard-rollback-[A-Za-z0-9_-]{1,64}\z/
        || !defined($manifest->{beforeToken}) || ref($manifest->{beforeToken})
        || $manifest->{beforeToken} !~ /\A[0-9a-f]{64}\z/
        || !defined($manifest->{afterToken}) || ref($manifest->{afterToken})
        || $manifest->{afterToken} !~ /\A[0-9a-f]{64}\z/
        || !defined($manifest->{draftPresent}) || ref($manifest->{draftPresent})
        || $manifest->{draftPresent} !~ /\A[01]\z/);
    return (undef, "Ungueltige Wizard-Transaktion in $filename")
        if ($manifest->{beforeToken} eq $manifest->{afterToken});
    return ($manifest, undef);
}

sub FHEMCMS_WizardGenerationPath {
    my ($dataDir, $generation) = @_;
    return undef if (!defined($generation) || $generation !~ /\Awizard-rollback-[A-Za-z0-9_-]{1,64}\z/);
    return File::Spec->catdir($dataDir, $generation);
}

sub FHEMCMS_WizardRemoveGeneration {
    my ($dataDir, $generation) = @_;
    my $path = FHEMCMS_WizardGenerationPath($dataDir, $generation);
    return 'Ungueltiger Wizard-Sicherungsname' if (!defined($path));
    return 'Wizard-Sicherung darf kein Symlink sein' if (-l $path);
    return undef if (!-e $path);
    my $errors;
    remove_tree($path, {safe => 1, error => \$errors});
    return 'Wizard-Sicherung konnte nicht entfernt werden' if ($errors && @{$errors});
    return undef;
}

sub FHEMCMS_WizardCleanupGenerations {
    my ($dataDir, $keep) = @_;
    opendir(my $dh, $dataDir) or return "Wizard-Sicherungen konnten nicht gelesen werden: $!";
    my @generations = grep { /\Awizard-rollback-[A-Za-z0-9_-]{1,64}\z/ && $_ ne $keep } readdir($dh);
    closedir($dh) or return "Wizard-Sicherungen konnten nicht geschlossen werden: $!";
    for my $generation (@generations) {
        my $error = FHEMCMS_WizardRemoveGeneration($dataDir, $generation);
        return $error if (defined($error));
    }
    return undef;
}

sub FHEMCMS_WizardReadSnapshot {
    my ($dataDir, $manifest, $liveBytes) = @_;
    my $directory = FHEMCMS_WizardGenerationPath($dataDir, $manifest->{generation});
    return (undef, 'Wizard-Sicherung ist nicht verfügbar') if (!defined($directory) || -l $directory || !-d $directory);
    my $draftPath = File::Spec->catfile($directory, 'draft.json');
    if ($manifest->{draftPresent}) {
        return (undef, 'Wizard-Entwurfssicherung ist nicht verfügbar') if (-l $draftPath || !-f $draftPath);
        my ($bytes, $readError) = FHEMCMS_ReadFile($draftPath);
        return (undef, $readError) if (defined($readError));
        return (undef, 'Wizard-Sicherung stimmt nicht mit dem vorherigen Zustand ueberein')
            if (FHEMCMS_WizardTokenFromBytes($liveBytes, $bytes, 1) ne $manifest->{beforeToken});
        my $config = eval { JSON::PP->new->utf8->decode($bytes) };
        return (undef, 'Wizard-Entwurfssicherung ist ungueltig') if ($@ || !defined($config));
        my $schema = ref($config) eq 'HASH' && defined($config->{schemaVersion})
            && !ref($config->{schemaVersion}) && $config->{schemaVersion} =~ /\A[67]\z/
            ? 0 + $config->{schemaVersion} : 5;
        my $validation = FHEMCMS_ValidateConfig($config, $schema);
        return (undef, "Wizard-Entwurfssicherung ist ungueltig: $validation") if (defined($validation));
        return ({config => $config, bytes => $bytes}, undef);
    }
    return (undef, 'Wizard-Sicherung stimmt nicht mit dem vorherigen Zustand ueberein')
        if (FHEMCMS_WizardTokenFromBytes($liveBytes, '', 0) ne $manifest->{beforeToken});
    return ({config => undef, bytes => ''}, undef);
}

sub FHEMCMS_ReadWizardRollback {
    my ($dataDir, $currentToken) = @_;
    my ($manifest, $error) = FHEMCMS_WizardManifest($dataDir, 'wizard-rollback.json', {save => 1});
    return (undef, $error) if (defined($error));
    return (undef, undef) if (!$manifest);
    my ($raw, $rawError) = FHEMCMS_WizardRawToken($dataDir);
    return (undef, $rawError) if (defined($rawError));
    return (undef, 'Zustand wurde waehrend der Wizard-Rollback-Pruefung geaendert')
        if ($raw->{token} ne $currentToken);
    if ($manifest->{afterToken} ne $currentToken) {
        my $removeError = FHEMCMS_WizardRemoveGeneration($dataDir, $manifest->{generation});
        return (undef, $removeError) if (defined($removeError));
        my $pointerPath = File::Spec->catfile($dataDir, 'wizard-rollback.json');
        return (undef, "Veralteter Wizard-Rollback-Marker konnte nicht entfernt werden: $!")
            if (!unlink($pointerPath));
        return (undef, undef);
    }
    my ($snapshot, $snapshotError) = FHEMCMS_WizardReadSnapshot($dataDir, $manifest, $raw->{live});
    return (undef, $snapshotError) if (defined($snapshotError));
    return ({manifest => $manifest, %{$snapshot}}, undef);
}

sub FHEMCMS_RecoverWizardRollback {
    my ($dataDir) = @_;
    my ($pending, $pendingError) = FHEMCMS_WizardManifest($dataDir, 'wizard-rollback.pending.json',
        {save => 1, undo => 1});
    return $pendingError if (defined($pendingError));
    return undef if (!$pending);
    my ($raw, $rawError) = FHEMCMS_WizardRawToken($dataDir);
    return $rawError if (defined($rawError));
    my $pointerPath = File::Spec->catfile($dataDir, 'wizard-rollback.json');
    if ($pending->{action} eq 'undo') {
        my ($pointer, $pointerError) = FHEMCMS_WizardManifest($dataDir, 'wizard-rollback.json', {save => 1});
        return $pointerError if (defined($pointerError));
        return 'Wizard-Rollback-Journal passt nicht zur Sicherung'
            if (($pointer && ($pointer->{generation} ne $pending->{generation}
                    || $pointer->{afterToken} ne $pending->{beforeToken}
                    || $pointer->{beforeToken} ne $pending->{afterToken}
                    || $pointer->{draftPresent} != $pending->{draftPresent}))
                || (!$pointer && $raw->{token} eq $pending->{beforeToken}));
    }
    if ($raw->{token} eq $pending->{afterToken}) {
        if ($pending->{action} eq 'save') {
            my (undef, $snapshotError) = FHEMCMS_WizardReadSnapshot($dataDir, $pending, $raw->{live});
            return $snapshotError if (defined($snapshotError));
            my $pointer = {action => 'save', %{$pending}};
            my $writeError = FHEMCMS_WizardAtomicWrite($pointerPath,
                JSON::PP->new->utf8->canonical->encode($pointer));
            return $writeError if (defined($writeError));
            my $cleanupError = FHEMCMS_WizardCleanupGenerations($dataDir, $pending->{generation});
            return $cleanupError if (defined($cleanupError));
        } else {
            my $removeError = FHEMCMS_WizardRemoveGeneration($dataDir, $pending->{generation});
            return $removeError if (defined($removeError));
            return "Wizard-Rollback-Marker konnte nicht entfernt werden: $!" if (-e $pointerPath && !unlink($pointerPath));
        }
    } elsif ($raw->{token} ne $pending->{beforeToken}) {
        return 'Wizard-Transaktion weicht vom gespeicherten Zustand ab; bitte Zustand sichern und manuell pruefen';
    } elsif ($pending->{action} eq 'save') {
        my $removeError = FHEMCMS_WizardRemoveGeneration($dataDir, $pending->{generation});
        return $removeError if (defined($removeError));
    }
    my $pendingPath = File::Spec->catfile($dataDir, 'wizard-rollback.pending.json');
    return "Wizard-Journal konnte nicht entfernt werden: $!" if (!unlink($pendingPath));
    return undef;
}

sub FHEMCMS_WizardRollbackDraft {
    my ($dataDir) = @_;
    my $recoveryError = FHEMCMS_RecoverWizardRollback($dataDir);
    return (undef, $recoveryError) if (defined($recoveryError));
    my ($raw, $rawError) = FHEMCMS_WizardRawToken($dataDir);
    return (undef, $rawError) if (defined($rawError));
    my ($rollback, $error) = FHEMCMS_ReadWizardRollback($dataDir, $raw->{token});
    return (undef, $error) if (defined($error));
    return ($rollback ? $rollback->{config} : undef, undef);
}

sub FHEMCMS_WriteWizardVersion5Draft {
    my ($dataDir, $encoded, $expectedToken) = @_;
    my ($raw, $rawError) = FHEMCMS_WizardRawToken($dataDir);
    return $rawError if (defined($rawError));
    return 'Zustand ist veraltet; bitte erneut laden' if ($raw->{token} ne $expectedToken);
    my $afterToken = FHEMCMS_WizardTokenFromBytes($raw->{live}, $encoded, 1);
    return 'Wizard-Erstellung hat keine Aenderung am Entwurf' if ($afterToken eq $expectedToken);

    my $snapshot = eval { tempdir('wizard-rollback-XXXXXXXX', DIR => $dataDir, CLEANUP => 0) };
    return 'Wizard-Sicherung konnte nicht angelegt werden' if ($@ || !defined($snapshot));
    my $generation = File::Basename::basename($snapshot);
    if ($raw->{draftPresent}) {
        my $snapshotError = FHEMCMS_WizardAtomicWrite(File::Spec->catfile($snapshot, 'draft.json'), $raw->{draft});
        if (defined($snapshotError)) {
            my $removeError = FHEMCMS_WizardRemoveGeneration($dataDir, $generation);
            Log3('FHEMCMS', 1, "FHEMCMS: unvollstaendige Wizard-Sicherung konnte nicht entfernt werden: $removeError")
                if (defined($removeError));
            return $snapshotError;
        }
    }

    my $pending = {
        action => 'save', generation => $generation, beforeToken => $expectedToken,
        afterToken => $afterToken, draftPresent => $raw->{draftPresent},
    };
    my $pendingPath = File::Spec->catfile($dataDir, 'wizard-rollback.pending.json');
    my $pendingError = FHEMCMS_WizardAtomicWrite($pendingPath,
        JSON::PP->new->utf8->canonical->encode($pending));
    if (defined($pendingError)) {
        my $removeError = FHEMCMS_WizardRemoveGeneration($dataDir, $generation);
        Log3('FHEMCMS', 1, "FHEMCMS: unvollstaendige Wizard-Sicherung konnte nicht entfernt werden: $removeError")
            if (defined($removeError));
        return $pendingError;
    }

    my ($checkRaw, $checkError) = FHEMCMS_WizardRawToken($dataDir);
    return $checkError if (defined($checkError));
    if ($checkRaw->{token} ne $expectedToken && $checkRaw->{token} ne $afterToken) {
        return "Wizard-Journal konnte nach einer konkurrierenden Aenderung nicht entfernt werden: $!"
            if (!unlink($pendingPath));
        my $removeError = FHEMCMS_WizardRemoveGeneration($dataDir, $generation);
        return $removeError if (defined($removeError));
        return 'Zustand ist veraltet; bitte erneut laden';
    }

    my $writeError = FHEMCMS_WizardAtomicWrite(File::Spec->catfile($dataDir, 'draft.json'), $encoded);
    if (defined($writeError)) {
        my $recoveryError = FHEMCMS_RecoverWizardRollback($dataDir);
        return "$writeError; Wizard-Journal konnte nicht bereinigt werden: $recoveryError"
            if (defined($recoveryError));
        return $writeError;
    }
    return FHEMCMS_RecoverWizardRollback($dataDir);
}

sub FHEMCMS_UndoWizardDraft {
    my ($dataDir, $expectedToken) = @_;
    return 'Ungueltige Zustandskennung'
        if (!defined($expectedToken) || ref($expectedToken) || $expectedToken !~ /\A[0-9a-f]{64}\z/);
    my ($state, $stateError) = FHEMCMS_ReadVersion5State($dataDir, 1);
    return $stateError if (defined($stateError));
    return 'Zustand ist veraltet; bitte erneut laden' if ($state->{token} ne $expectedToken);
    return 'Es gibt keine rueckgaengig zu machende Wizard-Erstellung' if (!$state->{wizardRollback});
    my ($rollback, $rollbackError) = FHEMCMS_ReadWizardRollback($dataDir, $state->{token});
    return $rollbackError if (defined($rollbackError));
    return 'Wizard-Sicherung ist nicht verfügbar' if (!$rollback);

    my ($raw, $rawError) = FHEMCMS_WizardRawToken($dataDir);
    return $rawError if (defined($rawError));
    my $previousToken = FHEMCMS_WizardTokenFromBytes(
        $raw->{live}, $rollback->{bytes}, $rollback->{manifest}{draftPresent});
    my $pending = {
        action => 'undo', generation => $rollback->{manifest}{generation},
        beforeToken => $state->{token}, afterToken => $previousToken,
        draftPresent => $rollback->{manifest}{draftPresent},
    };
    my $pendingPath = File::Spec->catfile($dataDir, 'wizard-rollback.pending.json');
    my $pendingError = FHEMCMS_WizardAtomicWrite($pendingPath,
        JSON::PP->new->utf8->canonical->encode($pending));
    return $pendingError if (defined($pendingError));

    my ($checkRaw, $checkError) = FHEMCMS_WizardRawToken($dataDir);
    return $checkError if (defined($checkError));
    if ($checkRaw->{token} ne $pending->{beforeToken}
        && $checkRaw->{token} ne $pending->{afterToken}) {
        return "Wizard-Journal konnte nach einer konkurrierenden Aenderung nicht entfernt werden: $!"
            if (!unlink($pendingPath));
        return 'Zustand ist veraltet; bitte erneut laden';
    }
    return FHEMCMS_RecoverWizardRollback($dataDir)
        if ($checkRaw->{token} eq $pending->{afterToken});

    my $draftPath = File::Spec->catfile($dataDir, 'draft.json');
    my $restoreError;
    if ($pending->{draftPresent}) {
        $restoreError = FHEMCMS_WizardAtomicWrite($draftPath, $rollback->{bytes});
    } elsif (!unlink($draftPath)) {
        $restoreError = "Wizard-Entwurf konnte nicht entfernt werden: $!";
    }
    if (defined($restoreError)) {
        my $recoveryError = FHEMCMS_RecoverWizardRollback($dataDir);
        return "$restoreError; Wizard-Journal konnte nicht bereinigt werden: $recoveryError"
            if (defined($recoveryError));
        return $restoreError;
    }
    return FHEMCMS_RecoverWizardRollback($dataDir);
}

sub FHEMCMS_NormalizeWidgetIds {
    my ($config) = @_;
    my $copy = JSON::PP->new->decode(JSON::PP->new->encode($config));
    my (%reserved, %seen);
    for my $page (@{$copy->{pages}}) {
        $reserved{$_->{id}} = 1 for @{$page->{widgets}};
    }
    for my $page (@{$copy->{pages}}) {
        for my $widget (@{$page->{widgets}}) {
            my $id = $widget->{id};
            if ($seen{$id}) {
                my $number = 2;
                my $candidate;
                do {
                    my $suffix = '-' . $number++;
                    $candidate = substr($id, 0, 64 - length($suffix)) . $suffix;
                } while ($reserved{$candidate});
                $widget->{id} = $candidate;
                $reserved{$candidate} = 1;
            }
            $seen{$widget->{id}} = 1;
        }
    }
    return $copy;
}

sub FHEMCMS_SaveFreeformRollback {
    my ($dataDir, $token) = @_;
    my $name = File::Basename::basename($dataDir);
    my ($error, $mediaDir) = FHEMCMS_MediaDir($name);
    return $error if (defined($error));
    my $snapshot = eval { tempdir('freeform-rollback-XXXXXXXX', DIR => $dataDir) };
    return 'Freeform-Sicherung konnte nicht angelegt werden' if ($@ || !defined($snapshot));
    my $failure = sub {
        my ($message) = @_;
        my $errors;
        remove_tree($snapshot, {safe => 1, error => \$errors});
        Log3($name, 1, 'FHEMCMS: unvollstaendige Freeform-Sicherung konnte nicht entfernt werden')
            if ($errors && @{$errors});
        return $message;
    };
    my $backupMedia = File::Spec->catdir($snapshot, 'media');
    return $failure->("Medien-Sicherung konnte nicht angelegt werden: $!") if (!mkdir($backupMedia, 0700));
    for my $file ('config.json', 'draft.json', 'assets.json') {
        my $source = File::Spec->catfile($dataDir, $file);
        return $failure->("Symlink fuer $file ist nicht erlaubt") if (-l $source);
        next if ($file ne 'config.json' && !-e $source);
        my ($bytes, $readError) = FHEMCMS_ReadFile($source);
        return $failure->("$file: $readError") if (defined($readError));
        my $writeError = FHEMCMS_WriteUpgradeFile(File::Spec->catfile($snapshot, $file), $bytes, 0);
        return $failure->("$file: $writeError") if (defined($writeError));
    }
    for my $entry ([$mediaDir, 'media', $FHEMCMS_MEDIA_NAME],
        [File::Spec->catdir($dataDir, 'assets'), 'assets', qr/\A[0-9a-f]{32}\.(?:bin|svg)\z/]) {
        my ($sourceDir, $subdir, $filePattern) = @{$entry};
        return $failure->('Assetverzeichnis darf kein Symlink sein') if (-l $sourceDir);
        next if (!-e $sourceDir);
        my $destination = File::Spec->catdir($snapshot, $subdir);
        return $failure->("Asset-Sicherung konnte nicht angelegt werden: $!")
            if ($subdir ne 'media' && !mkdir($destination, 0700));
        opendir(my $dh, $sourceDir) or return $failure->("Medienverzeichnis nicht lesbar: $!");
        my @files = grep { $_ =~ $filePattern } readdir($dh);
        closedir($dh);
        for my $file (@files) {
            my $source = File::Spec->catfile($sourceDir, $file);
            # CMS media are immutable; removal/replacement unlinks their original directory entry.
            return $failure->('Mediendatei konnte nicht sicher hardverlinkt werden')
                if (-l $source || !-f $source || !link($source, File::Spec->catfile($destination, $file)));
        }
    }
    my ($state, $stateError) = FHEMCMS_ReadVersion5State($snapshot);
    return $failure->($stateError // 'Zustand der Freeform-Sicherung stimmt nicht ueberein')
        if (defined($stateError) || $state->{token} ne $token);
    return undef;
}

sub FHEMCMS_WriteVersion5Draft {
    my ($dataDir, $config, $expectedToken, $allowFreeform, $wizardRollback) = @_;
    return 'Ungueltige Zustandskennung'
        if (!defined($expectedToken) || ref($expectedToken) || $expectedToken !~ /\A[0-9a-f]{64}\z/);
    my $schema = $allowFreeform && ref($config) eq 'HASH' && defined($config->{schemaVersion})
        && !ref($config->{schemaVersion}) && $config->{schemaVersion} =~ /\A[67]\z/
        ? 0 + $config->{schemaVersion} : 5;
    my $error = FHEMCMS_ValidateConfig($config, $schema);
    return "Entwurf ist ungueltig: $error" if (defined($error));
    $config = FHEMCMS_NormalizeWidgetIds($config);
    my $encoded = JSON::PP->new->utf8->canonical->pretty->encode($config);
    return 'Konfiguration ist zu gross' if (length($encoded) > $FHEMCMS_MAX_CONFIG_BYTES);
    my ($state, $stateError) = FHEMCMS_ReadVersion5State($dataDir, $allowFreeform);
    return $stateError if (defined($stateError));
    return 'Zustand ist veraltet; bitte erneut laden' if ($state->{token} ne $expectedToken);
    if ($allowFreeform) {
        my $current = ($state->{draft} // $state->{live})->{schemaVersion};
        return 'Ein Schema-6-Entwurf darf nicht auf Schema 5 zurueckgesetzt werden'
            if (($current >= 6 || $state->{live}{schemaVersion} >= 6) && $schema < 6);
        return 'Ein Schema-7-Entwurf darf nicht auf ein älteres Schema zurückgesetzt werden'
            if (($current >= 7 || $state->{live}{schemaVersion} >= 7) && $schema < 7);
        if ($current == 5 && $schema >= 6) {
            return 'Schema 6 erfordert beim ersten Speichern mindestens eine Freeform-Seite'
                if ($schema == 6 && !grep { ($_->{layoutMode} // 'grid') eq 'freeform' } @{$config->{pages}});
            my $snapshotError = FHEMCMS_SaveFreeformRollback($dataDir, $expectedToken);
            return $snapshotError if (defined($snapshotError));
        }
    }
    return FHEMCMS_WriteWizardVersion5Draft($dataDir, $encoded, $expectedToken)
        if ($wizardRollback);

    my $tmp = File::Spec->catfile($dataDir, 'draft.json.v5.tmp');
    my $out;
    return "Temporaerer Entwurf konnte nicht angelegt werden: $!"
        if (!sysopen($out, $tmp, O_WRONLY | O_CREAT | O_EXCL, 0640));
    binmode($out, ':raw');
    my $written = print {$out} $encoded;
    my $synced = $written && $out->sync();
    my $closed = close($out);
    if (!$written || !$synced || !$closed) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaerer Entwurf konnte nicht entfernt werden: $!");
        return "Entwurf konnte nicht geschrieben werden: $reason";
    }
    ($state, $stateError) = FHEMCMS_ReadVersion5State($dataDir, $allowFreeform);
    if (defined($stateError) || $state->{token} ne $expectedToken) {
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaerer Entwurf konnte nicht entfernt werden: $!");
        return defined($stateError) ? $stateError : 'Zustand ist veraltet; bitte erneut laden';
    }
    if (!rename($tmp, File::Spec->catfile($dataDir, 'draft.json'))) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaerer Entwurf konnte nicht entfernt werden: $!");
        return "Entwurf konnte nicht gespeichert werden: $reason";
    }
    return undef;
}

sub FHEMCMS_DiscardVersion5Draft {
    my ($dataDir, $expectedToken, $allowFreeform) = @_;
    return 'Ungueltige Zustandskennung'
        if (!defined($expectedToken) || ref($expectedToken) || $expectedToken !~ /\A[0-9a-f]{64}\z/);
    my ($state, $error) = FHEMCMS_ReadVersion5State($dataDir, $allowFreeform);
    return $error if (defined($error));
    return 'Zustand ist veraltet; bitte erneut laden' if ($state->{token} ne $expectedToken);
    return 'Es gibt keinen Entwurf zum Verwerfen' if (!defined($state->{draft}));
    return "Entwurf konnte nicht geloescht werden: $!"
        if (!unlink(File::Spec->catfile($dataDir, 'draft.json')));
    return undef;
}

sub FHEMCMS_PublishVersion5Draft {
    my ($dataDir, $expectedToken, $allowFreeform) = @_;
    return (undef, 'Ungueltige Zustandskennung')
        if (!defined($expectedToken) || ref($expectedToken) || $expectedToken !~ /\A[0-9a-f]{64}\z/);
    my ($state, $error) = FHEMCMS_ReadVersion5State($dataDir, $allowFreeform);
    return (undef, $error) if (defined($error));
    return (undef, 'Zustand ist veraltet; bitte erneut laden') if ($state->{token} ne $expectedToken);
    return (undef, 'Es gibt keinen Entwurf zum Veroeffentlichen') if (!defined($state->{draft}));
    return (undef, 'Schema-6-Live kann nicht mit einem Schema-5-Entwurf ersetzt werden')
        if ($state->{live}{schemaVersion} >= 6 && $state->{draft}{schemaVersion} < 6);
    return (undef, 'Schema-7-Live kann nicht mit einem älteren Entwurf ersetzt werden')
        if ($state->{live}{schemaVersion} >= 7 && $state->{draft}{schemaVersion} < 7);
    my $livePath = File::Spec->catfile($dataDir, 'config.json');
    my $draftPath = File::Spec->catfile($dataDir, 'draft.json');
    my ($live, $liveError) = FHEMCMS_ReadFile($livePath);
    return (undef, $liveError) if (defined($liveError));
    my ($draft, $draftError) = FHEMCMS_ReadFile($draftPath);
    return (undef, $draftError) if (defined($draftError));
    my $readToken = sha256_hex(length($live) . ':' . $live . '1:' . length($draft) . ':' . $draft);
    return (undef, 'Zustand ist veraltet; bitte erneut laden') if ($readToken ne $expectedToken);
    my $normalized = FHEMCMS_NormalizeWidgetIds($state->{draft});
    my $canonical = JSON::PP->new->utf8->canonical;
    $draft = $canonical->pretty->encode($normalized)
        if ($canonical->encode($normalized) ne $canonical->encode($state->{draft}));
    return (undef, 'Konfiguration ist zu gross') if (length($draft) > $FHEMCMS_MAX_CONFIG_BYTES);
    my $tmp = File::Spec->catfile($dataDir, 'config.json.v5.tmp');
    my $out;
    return (undef, "Temporaere Datei konnte nicht angelegt werden: $!")
        if (!sysopen($out, $tmp, O_WRONLY | O_CREAT | O_EXCL, 0640));
    binmode($out, ':raw');
    my $written = print {$out} $draft;
    my $synced = $written && $out->sync();
    my $closed = close($out);
    if (!$written || !$synced || !$closed) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Datei konnte nicht entfernt werden: $!");
        return (undef, "Veroeffentlichung konnte nicht vorbereitet werden: $reason");
    }
    my ($backup, $backupError) = FHEMCMS_CreateRollbackBackup($dataDir, $live);
    if (defined($backupError)) {
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Datei konnte nicht entfernt werden: $!");
        return (undef, $backupError);
    }
    ($state, $error) = FHEMCMS_ReadVersion5State($dataDir, $allowFreeform);
    if (defined($error) || $state->{token} ne $expectedToken) {
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Datei konnte nicht entfernt werden: $!");
        return (undef, defined($error) ? $error : 'Zustand ist veraltet; bitte erneut laden');
    }
    if (!rename($tmp, $livePath)) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Datei konnte nicht entfernt werden: $!");
        return (undef, "Veroeffentlichung konnte nicht gespeichert werden: $reason");
    }
    return ($backup, "Live gespeichert, Entwurf konnte nicht geloescht werden: $!") if (!unlink($draftPath));
    return ($backup, undef);
}

# Versionierter Entwurfsvertrag.
sub FHEMCMS_Version5DraftCommand {
    my ($dataDir, @args) = @_;
    return FHEMCMS_LayoutDraftCommand($dataDir, 0, @args);
}

sub FHEMCMS_LayoutDraftCommand {
    my ($dataDir, $allowFreeform, $action, @args) = @_;
    return 'version5draft ist ein interner Befehl; bitte den CMS-Editor verwenden'
        if (!defined($action) || (!ref($action) && $action eq ''));
    return 'Unbekannte versionierte Entwurfsaktion'
        if (!defined($action) || ref($action) || $action !~ /\A(?:save|wizard-save|wizard-undo|publish|discard)\z/);
    my $required = $action eq 'save' || $action eq 'wizard-save' ? 2 : 1;
    return "Versionierte Aktion $action erwartet $required Parameter" if (@args != $required);
    my $token = $args[0];
    return 'Ungueltige Zustandskennung'
        if (!defined($token) || ref($token) || $token !~ /\A[0-9a-f]{64}\z/);
    if ($action eq 'save' || $action eq 'wizard-save') {
        my $encoded = $args[1];
        return 'Konfiguration ist nicht Base64-kodiert'
            if (!defined($encoded) || ref($encoded));
        return 'Konfiguration ist zu gross' if (length($encoded) > 2 * $FHEMCMS_MAX_CONFIG_BYTES);
        return 'Konfiguration ist nicht Base64-kodiert' if ($encoded !~ /\A[A-Za-z0-9+\/]+={0,2}\z/);
        my $bytes = decode_base64($encoded);
        return 'Konfiguration ist nicht Base64-kodiert' if (encode_base64($bytes, '') ne $encoded);
        return 'Konfiguration ist zu gross' if (length($bytes) > $FHEMCMS_MAX_CONFIG_BYTES);
        my $config = eval { JSON::PP->new->utf8->decode($bytes) };
        return 'Konfiguration ist kein gueltiges JSON' if ($@ || !defined($config));
        return FHEMCMS_WriteVersion5Draft($dataDir, $config, $token, $allowFreeform,
            $action eq 'wizard-save');
    }
    return FHEMCMS_UndoWizardDraft($dataDir, $token) if ($action eq 'wizard-undo');
    return FHEMCMS_DiscardVersion5Draft($dataDir, $token, $allowFreeform) if ($action eq 'discard');
    my (undef, $error) = FHEMCMS_PublishVersion5Draft($dataDir, $token, $allowFreeform);
    return $error;
}

sub FHEMCMS_UpgradePending {
    my ($dataDir) = @_;
    my $journal = File::Spec->catfile($dataDir, 'layout-upgrade.json');
    return (-e $journal || -l $journal)
        ? 'Historische Layoutumstellung unvollstaendig; CMS-Zugriff gesperrt, Sicherungen pruefen'
        : undef;
}

sub FHEMCMS_WriteUpgradeFile {
    my ($path, $bytes, $replace) = @_;
    my $tmp = "$path.upgrade.tmp";
    if (-e $tmp || -l $tmp) {
        return 'Temporaere Umstellungsdatei darf kein Symlink sein' if (-l $tmp);
        my ($partial, $partialError) = FHEMCMS_ReadFile($tmp);
        return $partialError if (defined($partialError));
        return 'Fremde temporaere Umstellungsdatei; Sicherungen pruefen' if (index($bytes, $partial) != 0);
        return "Unterbrochene Umstellungsdatei konnte nicht entfernt werden: $!" if (!unlink($tmp));
        Log3('FHEMCMS', 3, 'FHEMCMS: unterbrochene temporaere Umstellungsdatei wird neu geschrieben');
    }
    my $out;
    return "Umstellungsdatei konnte nicht angelegt werden: $!"
        if (!sysopen($out, $tmp, O_WRONLY | O_CREAT | O_EXCL, 0640));
    binmode($out, ':raw');
    my $written = print {$out} $bytes;
    my $synced = $written && $out->sync();
    my $closed = close($out);
    my ($verify, $readError) = FHEMCMS_ReadFile($tmp);
    my $error = (!$written || !$synced || !$closed) ? "Umstellungsdatei konnte nicht geschrieben werden: $!"
        : defined($readError) ? $readError
        : $verify ne $bytes ? 'Umstellungsdatei stimmt nicht ueberein'
        : (-l $path) ? 'Symlink fuer Umstellungsdatei ist nicht erlaubt'
        : undef;
    if (!defined($error)) {
        if ($replace) {
            $error = "Umstellungsdatei konnte nicht gespeichert werden: $!" if (!rename($tmp, $path));
        } else {
            $error = "Umstellungsjournal konnte nicht gespeichert werden: $!" if (!link($tmp, $path));
        }
    }
    if (-e $tmp) {
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Umstellungsdatei konnte nicht entfernt werden: $!");
    }
    return $error;
}

# Zustandsgebundener Restore-Vertrag.
sub FHEMCMS_RestoreCommand {
    my ($dataDir, $token, $backupName) = @_;
    return (undef, 'Ungueltige Restore-Bestaetigung')
        if (!defined($token) || ref($token) || $token !~ /\A[0-9a-f]{64}\z/);
    return FHEMCMS_CommitBackupRestore($dataDir, $backupName, $token);
}

# Atomarer Austausch nur nach verifiziertem Backup und erneuter Zustandspruefung.
sub FHEMCMS_ReplaceLiveWithRollback {
    my ($dataDir, $original, $encoded) = @_;
    my $live = File::Spec->catfile($dataDir, 'config.json');
    my $draft = File::Spec->catfile($dataDir, 'draft.json');
    return (undef, 'Entwurf vorhanden: zuerst veroeffentlichen oder verwerfen') if (-e $draft || -l $draft);
    return (undef, 'Live-Konfiguration darf kein Symlink sein') if (-l $live);
    my ($current, $currentError) = FHEMCMS_ReadFile($live);
    return (undef, $currentError) if (defined($currentError));
    return (undef, 'Vorschau ist veraltet; bitte erneut pruefen') if ($current ne $original);
    my $tmp = File::Spec->catfile($dataDir, 'config.json.restore.tmp');
    my $out;
    return (undef, "Temporaere Restore-Datei konnte nicht angelegt werden: $!")
        if (!sysopen($out, $tmp, O_WRONLY | O_CREAT | O_EXCL, 0640));
    binmode($out, ':raw');
    my $written = print {$out} $encoded;
    my $synced = $written && $out->sync();
    my $closed = close($out);
    if (!$written || !$synced || !$closed) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Restore-Datei konnte nicht entfernt werden: $!");
        return (undef, "Restore-Datei konnte nicht geschrieben werden: $reason");
    }

    my ($backup, $backupError) = FHEMCMS_CreateRollbackBackup($dataDir, $original);
    if (defined($backupError)) {
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Restore-Datei konnte nicht entfernt werden: $!");
        return (undef, $backupError);
    }
    my $checkError;
    if (-e $draft || -l $draft) {
        $checkError = 'Entwurf vorhanden: zuerst veroeffentlichen oder verwerfen';
    } elsif (-l $live) {
        $checkError = 'Live-Konfiguration darf kein Symlink sein';
    } else {
        my ($check, $error) = FHEMCMS_ReadFile($live);
        $checkError = defined($error) ? $error
            : $check ne $original ? 'Vorschau ist veraltet; bitte erneut pruefen' : undef;
    }
    if (defined($checkError)) {
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Restore-Datei konnte nicht entfernt werden: $!");
        return (undef, $checkError);
    }
    if (!rename($tmp, $live)) {
        my $reason = "$!";
        unlink($tmp) or Log3('FHEMCMS', 1, "FHEMCMS: temporaere Restore-Datei konnte nicht entfernt werden: $!");
        return (undef, "Restore konnte nicht gespeichert werden: $reason");
    }
    return ($backup, undef);
}

# Die Vorschau ist lesend; der Schreibbefehl prueft sie erneut.
sub FHEMCMS_PreviewBackupRestore {
    my ($dataDir, $backupName) = @_;
    return (undef, undef, FHEMCMS_UpgradePending($dataDir)) if (FHEMCMS_UpgradePending($dataDir));
    return (undef, undef, 'Ungueltiger Backup-Name')
        if (!defined($backupName) || ref($backupName)
            || $backupName !~ /\Aconfig\.json\.\d{8}-\d{6}(?:-\d+)?\.bak\z/);
    my $draft = File::Spec->catfile($dataDir, 'draft.json');
    return (undef, undef, 'Entwurf vorhanden: zuerst veroeffentlichen oder verwerfen') if (-e $draft || -l $draft);
    my $live = File::Spec->catfile($dataDir, 'config.json');
    my $backup = File::Spec->catfile($dataDir, $backupName);
    return (undef, undef, 'Symlinks sind fuer Restore nicht erlaubt') if (-l $live || -l $backup);
    my ($liveBytes, $liveError) = FHEMCMS_ReadFile($live);
    return (undef, undef, $liveError) if (defined($liveError));
    my ($backupBytes, $backupError) = FHEMCMS_ReadFile($backup);
    return (undef, undef, $backupError) if (defined($backupError));
    for my $entry ([$liveBytes, 'Live-Konfiguration'], [$backupBytes, 'Backup']) {
        my ($bytes, $label) = @{$entry};
        my $config = eval { JSON::PP->new->utf8->decode($bytes) };
        return (undef, undef, "$label ist kein gueltiges JSON") if ($@ || ref($config) ne 'HASH');
        my $error;
        if (defined($config->{schemaVersion}) && !ref($config->{schemaVersion})
            && $config->{schemaVersion} =~ /\A0{0,5}[567]\z/) {
            $error = FHEMCMS_ValidateConfig($config, 0 + $config->{schemaVersion});
        } else {
            (undef, $error) = FHEMCMS_ParseConfig($bytes);
        }
        return (undef, undef, "$label ist ungueltig: $error") if (defined($error));
    }
    my $token = sha256_hex(length($liveBytes) . ':' . $liveBytes . length($backupBytes) . ':' . $backupBytes);
    return ($backupBytes, $token, undef, $liveBytes);
}

sub FHEMCMS_CommitBackupRestore {
    my ($dataDir, $backupName, $expectedToken) = @_;
    return (undef, 'Ungueltige Vorschau-Bestaetigung')
        if (!defined($expectedToken) || ref($expectedToken) || $expectedToken !~ /\A[0-9a-f]{64}\z/);
    my ($backupBytes, $token, $error) = FHEMCMS_PreviewBackupRestore($dataDir, $backupName);
    return (undef, $error) if (defined($error));
    return (undef, 'Vorschau ist veraltet; bitte erneut pruefen') if ($token ne $expectedToken);
    my ($liveBytes, $readError) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'config.json'));
    return (undef, $readError) if (defined($readError));
    return (undef, 'Vorschau ist veraltet; bitte erneut pruefen')
        if (sha256_hex(length($liveBytes) . ':' . $liveBytes . length($backupBytes) . ':' . $backupBytes) ne $expectedToken);
    return FHEMCMS_ReplaceLiveWithRollback($dataDir, $liveBytes, $backupBytes);
}

sub FHEMCMS_CreateRollbackBackup {
    my ($dataDir, $bytes) = @_;
    my $stamp = strftime('%Y%m%d-%H%M%S', localtime());
    my ($name, $path, $out);
    my $created = 0;
    for (my $i = 0; $i <= 10000; $i++) {
        $name = 'config.json.' . $stamp . ($i ? "-$i" : '') . '.bak';
        $path = File::Spec->catfile($dataDir, $name);
        if (sysopen($out, $path, O_WRONLY | O_CREAT | O_EXCL, 0640)) {
            $created = 1;
            last;
        }
        return (undef, "Rollback-Sicherung konnte nicht angelegt werden: $!") if (!$!{EEXIST});
    }
    return (undef, 'Kein freier Name fuer Rollback-Sicherung') if (!$created);
    binmode($out, ':raw');
    my $written = print {$out} $bytes;
    my $synced = $written && $out->sync();
    my $closed = close($out);
    if (!$written || !$synced || !$closed) {
        my $reason = "$!";
        unlink($path) or Log3('FHEMCMS', 1, "FHEMCMS: unvollstaendige Rollback-Sicherung konnte nicht entfernt werden: $!");
        return (undef, "Rollback-Sicherung konnte nicht geschrieben werden: $reason");
    }
    my ($verify, $error) = FHEMCMS_ReadFile($path);
    if (defined($error) || $verify ne $bytes) {
        unlink($path) or Log3('FHEMCMS', 1, "FHEMCMS: ungueltige Rollback-Sicherung konnte nicht entfernt werden: $!");
        return (undef, defined($error) ? "Rollback-Sicherung nicht lesbar: $error" : 'Rollback-Sicherung stimmt nicht ueberein');
    }
    return ($name, undef);
}

sub FHEMCMS_ReadFile {
    my ($file) = @_;
    return (undef, 'Datei nicht gefunden') if (!-f $file);
    return (undef, 'Konfiguration ist zu gross') if (-s $file > $FHEMCMS_MAX_CONFIG_BYTES);
    open(my $in, '<:raw', $file) or return (undef, "Datei konnte nicht gelesen werden: $!");
    local $/;
    my $text = <$in>;
    close($in);
    return ($text, undef);
}

sub FHEMCMS_ReadConfig {
    my ($name, $dataDir) = @_;
    my ($text, $error) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, 'config.json'));
    return (undef, $error) if (defined($error));
    return FHEMCMS_ParseConfig($text);
}

sub FHEMCMS_WriteConfig {
    my ($name, $dataDir, $config, $target) = @_;
    $target //= 'config.json';
    my $isDraft = $target eq 'draft.json';
    my $error = FHEMCMS_ValidateConfig($config);
    return $error if (defined($error));

    $config = FHEMCMS_NormalizeWidgetIds($config) if ($config->{schemaVersion} == 5);
    my $text = JSON::PP->new->utf8->canonical->pretty->encode($config);
    return 'Konfiguration ist zu gross' if (length($text) > $FHEMCMS_MAX_CONFIG_BYTES);

    my $file = File::Spec->catfile($dataDir, $target);
    my $tmp = File::Spec->catfile($dataDir, "$target.tmp");
    unlink($tmp);
    my $out;
    return "Temporaere Datei konnte nicht angelegt werden: $!"
        if (!sysopen($out, $tmp, O_WRONLY | O_CREAT | O_EXCL, 0640));
    binmode($out, ':raw');
    my $written = print {$out} $text;
    my $closeOk = close($out);
    if (!$written || !$closeOk) {
        my $writeError = "$!";
        unlink($tmp);
        return "Konfiguration konnte nicht geschrieben werden: $writeError";
    }

    # Backups sichern nur den veroeffentlichten Stand; Entwurf-Speicherungen erzeugen keine.
    if (!$isDraft && -e $file) {
        my $stamp = strftime('%Y%m%d-%H%M%S', localtime());
        my $backup = File::Spec->catfile($dataDir, "config.json.$stamp.bak");
        for (my $i = 1; -e $backup; $i++) {
            $backup = File::Spec->catfile($dataDir, "config.json.$stamp-$i.bak");
        }
        if (!copy($file, $backup)) {
            my $copyError = "$!";
            unlink($tmp);
            return "Backup konnte nicht angelegt werden: $copyError";
        }
    }

    if (!rename($tmp, $file)) {
        my $renameError = "$!";
        unlink($tmp);
        return "Konfiguration konnte nicht gespeichert werden: $renameError";
    }

    return undef if ($isDraft);
    my @backups = FHEMCMS_ListBackups($dataDir);
    for my $old (@backups[$FHEMCMS_MAX_BACKUPS .. $#backups]) {
        unlink(File::Spec->catfile($dataDir, $old));
    }
    return undef;
}

sub FHEMCMS_ListBackups {
    my ($dataDir, $error) = @_;
    my $dh;
    if (!opendir($dh, $dataDir)) {
        $$error = "Backup-Verzeichnis konnte nicht gelesen werden: $!" if (defined($error));
        return ();
    }
    my @files = grep { /\Aconfig\.json\.\d{8}-\d{6}(?:-\d+)?\.bak\z/ } readdir($dh);
    if (!closedir($dh) && defined($error)) {
        $$error = "Backup-Verzeichnis konnte nicht geschlossen werden: $!";
        return ();
    }
    return sort { $b cmp $a } @files;
}

sub FHEMCMS_RestoreBackup {
    my ($name, $dataDir, $backupName) = @_;
    return 'Ungueltiger Backup-Name'
        if (!defined($backupName) || $backupName !~ /\Aconfig\.json\.\d{8}-\d{6}(?:-\d+)?\.bak\z/);
    my ($text, $error) = FHEMCMS_ReadFile(File::Spec->catfile($dataDir, $backupName));
    return $error if (defined($error));
    my ($config, $parseError) = FHEMCMS_ParseConfig($text);
    return "Backup ist ungueltig: $parseError" if (defined($parseError));
    return FHEMCMS_WriteConfig($name, $dataDir, $config);
}

sub FHEMCMS_IsChildPath {
    my ($path, $parent) = @_;
    my $relative = File::Spec->abs2rel($path, $parent);
    return 0 if (File::Spec->file_name_is_absolute($relative));
    my @parts = File::Spec->splitdir($relative);
    return 0 if (!@parts || $relative eq File::Spec->curdir()
        || grep { $_ eq File::Spec->updir() } @parts);
    return 1;
}

sub FHEMCMS_PathError {
    my ($message, $path, $errors) = @_;
    my @details;
    for my $entry (@{$errors || []}) {
        next if (ref($entry) ne 'HASH');
        for my $errorPath (keys %{$entry}) {
            push(@details, defined($entry->{$errorPath}) ? $entry->{$errorPath} : 'unbekannter Fehler');
        }
    }
    my $detail = join('; ', @details);
    $detail = 'unbekannter Dateisystemfehler' if ($detail eq '');
    Log3('FHEMCMS', 1, "FHEMCMS: $message ($path): $detail");
    return "$message: $detail";
}

sub FHEMCMS_HtmlEscape {
    my ($value) = @_;
    $value =~ s/&/&amp;/g;
    $value =~ s/</&lt;/g;
    $value =~ s/>/&gt;/g;
    $value =~ s/"/&quot;/g;
    $value =~ s/'/&#39;/g;
    return $value;
}

1;

=pod

=item summary Configurable CMS dashboards with a draft editor
=item summary_DE Konfigurierbare CMS-Seiten mit Entwurfseditor

=begin html

<a id="FHEMCMS"></a>
<h3>FHEMCMS</h3>
<p>FHEM CMS provides configurable dashboard pages and a draft editor.
Define a device with <code>define &lt;name&gt; fhemcms</code>, then use its
<code>CMS starten</code> or <code>Zeige Homepage</code> link.
<code>get &lt;name&gt; url</code> returns the homepage URL.</p>
<p>The complete embedded device reference is available in German:
<code>help &lt;name&gt; de</code>. With
<code>attr global language DE</code>, FHEM selects that reference automatically.</p>
<p>See the
<a href="https://github.com/stapetz/fhem-cms/blob/main/docs/ANWENDER.md">user guide</a>
for setup, editing and updates. Editing URLs are not an access-control boundary;
use FHEMWEB and FHEM permissions.</p>
<p>FHEM community discussion:
<a href="https://forum.fhem.de/index.php?topic=145824.0">fhem-cms forum thread</a>.</p>
<p>The read-only Network Map is available as a page widget. Until network
inventory data is available, live pages show an empty state; example devices
appear only in the labelled widget preview. The device dialog can, only after
an explicit click, probe a few HTTP(S) ports of that single stored private
IPv4 address in a BlockingCall worker and save the detected web interfaces as
services of that device. Vendor names come from a bundled list;
<code>set &lt;name&gt; updateOuiDb</code> additionally downloads the public
Wireshark manufacturer list (at most once a week). Service logos are only
downloaded from jsDelivr after
<code>attr &lt;name&gt; allowExternalLookups 1</code>.</p>

=end html

=begin html_DE

<a id="FHEMCMS"></a>
<h3>FHEMCMS</h3>
<p>SAT&gt;IP: DiSEqC-Quellen und Satelliten werden im Konfigurationsdialog des
Receiverwidgets eingestellt und mit dem Widget gespeichert (Standardquellen: 1,2).
Einzelne Quellen von 1 bis 4 oder die automatische Pruefung aller vier Quellen
sind moeglich, nur fuer ausgewaehlte Satelliten. Kein CMS-Attribut ist erforderlich.
Gemeinsame Receiverprofile bieten gespeicherte Einstellungen und Senderlisten
allen CMS auf demselben FHEM-Server an. Die Uebernahme erfolgt ausdruecklich
je Widget und wird erst durch Speichern und Veroeffentlichen angewendet;
andere Widgets bleiben unveraendert. Reine Einstellungsprofile ersetzen keine Senderliste.
Die Widgetoption fuer Datendienste ist standardmaessig aus. Senderlisten
kennzeichnen SD/HD/UHD, Radio und Pay-TV; Typ-, Qualitaets- und FTA-Filter
sind mit Satellitenfilter und Suche kombinierbar. Verschluesselte Sender
und Datendienste werden nicht wiedergegeben. Fehlende Metadaten alter Listen
bleiben unbekannt; fuer deren Ermittlung einen neuen Suchlauf starten.
Zwei Sekunden ohne TS-Daten beweisen keinen unbeschalteten Anschluss.
Bestehende Senderlisten bleiben erhalten. Im Live-Player stehen Satellitenfilter
und ein ausdruecklicher Download <code>eyetv_channels.json</code> bereit.
Der Download enthaelt private Receiver-URLs und ersetzt nicht den CMS-Streamproxy.</p>
<ul>
  <p>Grafische FHEM-Oberflaechen mit Seiten, Widgets und einer gemeinsamen
  Navigation. Jedes FHEMCMS-Device verwaltet eigene Inhalte, Entwuerfe und Bilder.
  Der Zugriff erfolgt ueber FHEMWEB; es gibt keine separate CMS-Anmeldung.
  Berechtigungen und Zugriffsschutz werden in FHEM/FHEMWEB eingerichtet.</p>
    <p>Die Auswahl der Hilfe richtet sich nach FHEMs globalem
    <code>language</code>-Attribut, nicht nach der Browser-Sprache. Einmalig die
    deutsche Vollhilfe mit <code>help &lt;name&gt; de</code> oeffnen; global mit
    <code>attr global language DE</code> auf Deutsch umstellen. Bei
    <code>autosave 0</code> die Aenderung mit <code>save</code> sichern.</p>
    <p>Forum und Fragen:
    <a href="https://forum.fhem.de/index.php?topic=145824.0">FHEM-Forum: fhem-cms</a>.</p>

  <a id="FHEMCMSdefine"></a>
  <h4>Define</h4>
  <code>define &lt;name&gt; FHEMCMS</code>
  <p>Beispiel: <code>define CMS FHEMCMS</code>. Der Name darf Buchstaben,
  Ziffern, Punkt, Unterstrich und Bindestrich enthalten. Das Device wird
  standardmaessig dem Raum <code>FHEM CMS</code> zugeordnet.
  <b>CMS starten</b> in der Device-/Raumansicht oeffnet den Editor;
  <b>Zeige Homepage</b> oeffnet den veroeffentlichten Stand.
  <code>get CMS url</code> liefert deren relativen URL-Pfad.</p>

  <a id="FHEMCMSset"></a>
  <h4>Set</h4>
  <ul>
    <li><code>set &lt;name&gt; rebuild</code>: erzeugt die Startseite mit aktuellen
    Asset-Verweisen neu. Gespeicherte Seiten und Widgets bleiben erhalten.</li>
    <li><code>set &lt;name&gt; scanNetwork live|draft &lt;widget-id&gt;</code>:
    startet manuell einen einzelnen, begrenzten Nachbarschaftsscan. Das CIDR
    wird serverseitig aus genau diesem Network-Map-Widget und der angegebenen
    Live- oder Entwurfskonfiguration gelesen. Es werden nur ausgerichtete
    private Netze von /24 bis /30 akzeptiert; Ports oder Dienste werden nicht
    geprueft. Im BlockingCall-Worker wird pro Host
    eine leere UDP-Nachbarprobe gesendet und anschliessend Linux
    <code>/proc/net/arp</code> gelesen. Es gibt keine automatische Wiederholung.</li>
    <li><code>set &lt;name&gt; probeNetworkServices &lt;kodierter-datensatz&gt;</code>:
    technischer Transportbefehl der Netzwerkkarte fuer &bdquo;Web-UI automatisch
    erkennen&ldquo;. Nach einem Klick im Geraetedialog prueft ein
    BlockingCall-Worker fuer genau ein gespeichertes Inventargeraet hoechstens
    zwoelf HTTP(S)-Ports seiner privaten IPv4-Adresse und optional eine URL auf
    genau dieser Adresse. Gelesen werden Statuszeile, Antwortkopf und
    Seitentitel der Startseite; es werden keine Zugangsdaten gesendet. Treffer
    werden als Dienste des Geraets gespeichert, ohne Name, URL oder Startmodus
    bestehender Eintraege zu aendern. Es gibt keine automatische Wiederholung
    und keinen Scan ganzer Netze.</li>
    <li><code>set &lt;name&gt; updateOuiDb</code>: laedt die oeffentliche
    Wireshark-Herstellerliste
    (<code>https://www.wireshark.org/download/automated/data/manuf</code>)
    nicht-blockierend herunter, speichert die 24-Bit-MAC-Praefixe als
    <code>oui_cache.txt</code> im CMS-Datenverzeichnis und ergaenzt fehlende
    Herstellernamen im Netzwerkinventar. Die Liste wird hoechstens einmal pro
    Woche neu geladen; dazwischen werden nur fehlende Hersteller ergaenzt. Es
    werden keine Geraetedaten uebertragen. Der Stand steht im Reading
    <code>ouiDbStatus</code>. Ohne diesen Befehl gilt die mitgelieferte
    Basisliste fuer Smart-Home- und Heimnetz-Hersteller, die zusaetzlich eine
    Geraeterolle vorschlaegt.</li>
    <li><code>set &lt;name&gt; cacheServiceIcons &lt;app[,app...]&gt;</code>:
    technischer Transportbefehl der Netzwerkkarte. Nur mit
    <code>attr &lt;name&gt; allowExternalLookups 1</code> laedt FHEM fuer bis
    zu acht App-Kennungen je ein Logo aus dem Projekt Dashboard Icons ueber
    jsDelivr und legt es als <code>&lt;app&gt;.svg</code> oder
    <code>&lt;app&gt;.png</code> im Assetmanager-Ordner
    <code>device-icons</code> ab.</li>
    <li><code>set &lt;name&gt; purge &lt;name&gt;</code>: loescht die zugehoerigen
    CMS-Daten, Bilder und Startseite dauerhaft. Der wiederholte Device-Name
    bestaetigt die Loeschung. Anschliessend das FHEM-Device loeschen.
    <code>delete &lt;name&gt;</code> allein laesst CMS-Dateien erhalten.</li>
    <li>Die gemeinsame Verwaltungsseite <code>/fhem/fhem-cms/admin.html</code>
    (FHEMWEB-Pfad ggf. anpassen) ist nach expliziter Freigabe mit
    <code>attr &lt;name&gt; adminMenu 1</code> in beiden Editoren unter
    <b>Datei / Globale CMS Administration</b> verlinkt.
    Ohne Attribut oder bei <code>0</code> fehlt der Menueeintrag.
    Nach Aenderung die CMS-Seite neu laden. Dies ist keine Zugriffssperre
    fuer die direkte URL; FHEMWEB-Berechtigungen bleiben erforderlich.
    Sie bietet einen manuellen Neuaufbau und eine tabellarische Ansicht
    des gemeinsamen Log-Caches fuer aktuell vorhandene, berechtigte Devices
    mit Logquelle pro Reading. Die Anzeige beschreibt den Cache und nicht
    zwingend die fuer ein Diagramm verwendete Quelle,
    bestaetigte Sammelloeschung (Purge vor Delete) und separat
    die Bereinigung eindeutig zuordenbarer verwaister CMS-Verzeichnisse.
    FHEMWEB-Rechte bleiben erforderlich. Die CSRF-Pruefung folgt der
    FHEMWEB-Einstellung: Bei explizitem <code>csrfToken none</code> entfaellt
    sie, andernfalls wird ein gueltiger Token verlangt. Kein
    automatisches Backup und kein globales <code>save</code>.</li>
    <li>Entwurf, Veroeffentlichen, Verwerfen, Sicherungen und Bilder werden
    vorzugsweise im CMS-Editor bedient. Die dort verwendeten technischen
    Transportbefehle sind keine Anleitung zum manuellen Schreiben von JSON.
    Alte <code>config</code>-/ <code>draft</code>-Schreibwege sind fuer Schema 5
    gesperrt; Sicherungen nur ueber den passenden Editorablauf wiederherstellen.</li>
  </ul>

  <a id="FHEMCMSget"></a>
  <h4>Get</h4>
  <ul>
    <li><code>get &lt;name&gt; url</code>: URL der CMS-Homepage.</li>
        <li><code>get &lt;name&gt; networkmap</code>: liest Scanstatus, letztes
        Ergebnis und Netzbereich fuer das Network-Map-Widget.</li>
        <li><code>get &lt;name&gt; fritzmeshsnapshot &lt;FritzSmart&gt; [refresh]</code>:
        startet bei Bedarf einen asynchronen Snapshot und liefert JSON mit
        <code>status</code> pending, error oder done. Bei error steht ein
        technischer Fehlercode in <code>error</code>; bei done enthaelt
        <code>devices</code> ausschliesslich UID, name, friendly_name,
        vendorname, mesh_UIDs, online, active und link_list mit entry-Feldern
        is_uplink, is_connected, remote_dev_mesh_uid und media_type.
        Fehlende Felder bleiben weg. Die UIDs gelten nur innerhalb dieses
        Snapshots. mesh_UIDs ist eine Zeichenkette. Die Ausgabe ist auf
        2048 Geraete, 64 Listen je Geraet, 128 Eintraege je Liste,
        8192 Eintraege insgesamt und 512 KiB begrenzt.
        Pro Quelle werden Ergebnisse 60 Sekunden, Fehler 300 Sekunden
        zwischengespeichert; refresh umgeht diese Grenzen nicht.
        FHEMWEB muss get und beide Devices erlauben. FritzSmart verwendet
        seine vorhandene Anmeldung; im Fork erneuerte Sitzungen und
        Zaehler werden nicht in den Hauptprozess uebernommen. Ein dort
        veralteter Zugang kann daher bis zur regulaeren Erneuerung durch
        FritzSmart zu Fehlern fuehren. Keine SID oder Zugangsdaten werden
        zurueckgegeben. Unter Windows ist dieser Worker nicht verfuegbar.</li>
        <li><code>get &lt;name&gt; serviceicons</code>: liest die Dienst-Logos
        aus dem Assetmanager-Ordner <code>device-icons</code> (Dateiname
        <code>&lt;app&gt;.svg|png|webp|jpg|gif</code>), die lokale App-Liste
        und ob externe Abrufe freigegeben sind.</li>
    <li><code>get &lt;name&gt; status</code>: zeigt an, ob ein Entwurf vorhanden ist.</li>
    <li><code>get &lt;name&gt; backups</code>: verfuegbare Konfigurationssicherungen.</li>
    <li><code>get &lt;name&gt; media</code>: gespeicherte Bilder.</li>
    <li><code>get &lt;name&gt; icons</code>: verfuegbare FHEM-Symbole.</li>
    <li><code>get &lt;name&gt; layoutformat</code>: gespeicherte Schema-Version.</li>
    <li><code>get &lt;name&gt; ftuidevices</code>: zugreifbare HTTPSRV-/FUIP-Einstiege mit Device-Alias anzeigen.</li>
    <li><code>get &lt;name&gt; fuipmigration &lt;device&gt;</code>: geladene FUIP-Seiten als begrenzte, berechtigungsgepruefte Importstruktur lesen, ohne CFG-Auswertung oder Quellenaenderung.</li>
    <li><code>get &lt;name&gt; ftuisources [verzeichnis|device &lt;device&gt;]</code>: HTML-Seiten in den FTUI-Standardverzeichnissen,
        einem benannten Verzeichnis direkt unter <code>www</code> oder dem sicheren Verzeichnis eines HTTPSRV-Devices lesend suchen.</li>
    <li><code>get &lt;name&gt; logreadings &lt;device&gt; [auto|dblog|filelog]</code>:
    verfuegbare protokollierte Readings fuer Diagramme aus dem gemeinsamen
    Log-Cache. Der erste Aufbau und der taegliche Neuaufbau um 03:00 Uhr
    FHEM-Serverzeit laufen im Hintergrund. Beim erstmaligen Aufbau wird
    voruebergehend <code>{"status":"pending"}</code> zurueckgegeben.
    Bei Fehlern bleiben vorhandene Daten erhalten und werden als moeglicherweise
    veraltet gekennzeichnet. Die globale Administration kann den Cache neu aufbauen.
    FileLogs mit externem <code>archivecmd</code>, eigenem <code>outputFormat</code>
    oder zeitabhaengigen Verzeichnissen werden nicht vollstaendig unterstuetzt
    und erzeugen eine sichtbare Warnung.</li>
    <li><code>get &lt;name&gt; logdevices [auto|dblog|filelog]</code>:
    protokollierte Devices aus demselben Cache.</li>
    <li><code>get &lt;name&gt; history &lt;device&gt; &lt;reading&gt;
    [24h|7d|30d|365d] [auto|raw|15m|1h|1d] [auto|dblog|filelog]</code>:
    historische Werte aus der ausgewaehlten Protokollquelle.</li>
  </ul>

  <a id="FHEMCMSattr"></a>
  <h4>Attribute</h4>
  <ul>
        <li><code>allowExternalLookups 0|1</code>: Standard ist aus. Mit
        <code>1</code> darf die Netzwerkkarte Logos fuer Dienste mit App-Typ
        einmalig von <code>cdn.jsdelivr.net</code> (Projekt Dashboard Icons)
        laden und im Assetmanager-Ordner <code>device-icons</code> ablegen;
        der Browser darf fuer die App-Suche im
        Dienstdialog die Icon-Liste von <code>raw.githubusercontent.com</code>
        und Logo-Vorschauen von <code>cdn.jsdelivr.net</code> abrufen.
        Uebertragen wird dabei nur der Name der App, keine Geraeteadresse.</li>
    <li><code>historySource auto|dblog|filelog</code>: bevorzugte Quelle fuer
    Diagrammdaten; <code>auto</code> waehlt eine verfuegbare Quelle.</li>
    <li><code>dbLog &lt;DbLog-Device&gt;</code>: DbLog-Quelle fuer historische Werte.</li>
    <li><code>fileLog &lt;FileLog-Device&gt;</code>: FileLog-Quelle fuer historische Werte.</li>
    <li>Allgemeine FHEM-Attribute wie <code>room</code>, <code>alias</code> und
    <code>verbose</code> koennen wie gewohnt verwendet werden.</li>
  </ul>

  <h4>CMS bedienen</h4>
  <p>Die Homepage zeigt den veroeffentlichten Stand. Zum Bearbeiten den
  URL-Parameter <code>?mode=edit</code> verwenden. Im Editor Seiten verwalten,
  Widgets einfuegen, verschieben und skalieren. Aenderungen werden als Entwurf
  gespeichert; erst <b>Veroeffentlichen</b> uebernimmt sie in die Homepage.
  <b>Vorschau</b> zeigt den Entwurf, ohne ihn zu veroeffentlichen.
  <b>Verwerfen</b> entfernt nur den Entwurf. Der Bearbeitungsparameter ist
  keine Zugriffssperre.</p>
  <p>Der <b>Einrichtungsassistent</b> bietet Magic sowie gefuehrte Raum- und
  Geraeteauswahl mit waehlbaren Widgets und aktionsfreien Vorschauen.
  Wiederholen ersetzt nach Bestaetigung alle Entwurfsseiten samt Layout.
  Nach Veroeffentlichung wird der Assistent nicht mehr angeboten.
  <b>Bild anzeigen / Slideshow</b> zeigt Einzelbilder oder Bildfolgen aus
  lokalen Assets. Auswahlreihenfolge, Ordner, Hintergrund und automatischer
  Bildwechsel werden im Widgetdialog eingestellt. Bebilderte Anleitungen:
  <a href="https://github.com/stapetz/fhem-cms/wiki/Einrichtungsassistent">Einrichtung</a>
  und <a href="https://github.com/stapetz/fhem-cms/wiki/Bild-anzeigen-und-Slideshow">Bildgalerie</a>.</p>
    <p>Die read-only <b>Netzwerkkarte</b> kann als Widget eingefuegt werden.
    Ohne Inventardaten zeigt sie auf der Live-Seite einen Leerzustand; die
    gekennzeichnete Vorschau verwendet ausschliesslich Beispieldaten. Im Modal
    stehen Mausrad und Zoomknopfe, <code>Shift</code> + Ziehen und Pfeiltasten
    zum Navigieren bereit. Unbekannte Rollen und Verbindungen werden nicht als
    bestaetigt dargestellt.</p>
    <p>Das <b>Anzeigeinstrument</b> zeigt ein numerisches Reading als Balken
  oder Halbkreis und sendet keine Geraetebefehle. In <b>Containern</b> lassen
  sich Widgets direkt anordnen und zwischen Container und Seitenflaeche
  verschieben. Device- und Readingfelder oeffnen ihre Auswahl direkt;
  Farbfelder verwenden den nativen Farbwaehler.</p>
  <p>Seiteneinstellungen enthalten Theme, Rahmen, Rasterdichte und globale
  Titelausrichtung. Bilder werden im jeweiligen CMS-Device gespeichert:
  Der gemeinsame <b>Assetmanager</b> unter <b>Bearbeiten</b> verwaltet Bilder und
  Dokumente mit Ordnern. Bild-/Dokumentauswahl in Widgets verwendet denselben
  Dialog. Vorgaben: Bilder bis 3 MiB, Dokumente bis 20 MiB, zusammen 500 MiB
  pro Device; die Administration erlaubt angepasste Typfreigaben und Limits.
  Bild entfernen loescht nur den Widgetverweis. Verwendete Assets sind vor
  Loeschung geschuetzt. Assetaenderungen gelten unabhaengig vom Seitenentwurf.
  Die installierte Modulversion steht im Internal <code>VERSION</code>.
  Sie wird auch gesetzt, wenn die anschliessende Initialisierung fehlschlaegt;
  die Versionsangabe allein bestaetigt keine erfolgreiche Initialisierung.
  Nach Updates FHEM neu starten und CMS-Browserseiten vollstaendig neu laden.</p>
  <p>Ausfuehrliche Anleitung:
  <a href="https://github.com/stapetz/fhem-cms/blob/main/docs/ANWENDER.md">Anwenderdokumentation</a>.
  Rueckmeldungen ohne Zugangsdaten oder andere sensible Inhalte als
  <a href="https://github.com/stapetz/fhem-cms/issues">GitHub-Issue</a> melden.</p>
</ul>

=end html_DE

=cut
