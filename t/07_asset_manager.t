use strict;
use warnings;
use Test::More;
use File::Temp qw(tempdir);
use File::Path qw(make_path);
use File::Spec;
use JSON::PP ();
use MIME::Base64 qw(encode_base64 decode_base64);
our (%attr, %defs, %data, $FW_chash, $FW_headerlines, $FW_httpRetCode, %FHEMCMS_ASSET_UPLOADS);
my (@logs, @timers, @buffers);
sub Log3 { push(@logs, [@_]); }
sub InternalTimer { push(@timers, [@_]); }
sub RemoveInternalTimer {}
my $authorized = 1;
sub Authorized { return $authorized; }
sub FW_addToWritebuffer { push(@buffers, $_[1]); $_[0]{callback} = $_[2]; return 1; }
sub TcpServer_Close { delete($_[0]{FD}); }
require './FHEM/01_FHEMCMS.pm';
my $json = JSON::PP->new->utf8->canonical;
my $root = tempdir(CLEANUP => 1);
$attr{global}{modpath} = $root;
make_path("$root/fhem-cms-data/CMS", "$root/www/fhem-cms/CMS/media");
my $dir = "$root/fhem-cms-data/CMS";
my $config = { schemaVersion => 5, theme => 'dark', settings => { layoutMode => 'grid', gridColumns => 12 },
    navigation => { orientation => 'horizontal', grid => { col => 1, row => 1, w => 12, h => 1 } },
    pages => [{ id => 'start', title => 'Start', widgets => [] }] };
sub write_bytes {
    my ($path, $bytes) = @_;
    open(my $fh, '>:raw', $path) or die $!;
    print {$fh} $bytes or die $!;
    close($fh) or die $!;
}
write_bytes("$dir/config.json", $json->encode($config));
my $initial = $json->encode($config);
my $call = sub { $json->decode(FHEMCMS_AssetsDispatch('CMS', $_[0])); };
my $state = $call->({op => 'list'});
is($state->{policy}{imageBytes}, 3145728, 'image default 3 MiB');
is($state->{policy}{documentBytes}, 20971520, 'document default 20 MiB');
is($state->{policy}{totalBytes}, 524288000, 'total default 500 MiB');
ok($state->{policy}{types}{$_}, "$_ enabled by default") for qw(pdf doc docx xls xlsx ppt pptx odt ods odp txt csv png jpg jpeg gif svg);
my $change = sub {
    my (%request) = @_;
    my $reply = $call->({%request, token => $state->{token}});
    $state = $reply->{state} if ($reply->{state});
    return $reply;
};
my $upload = sub {
    my ($name, $bytes, $folder, $variantOf) = @_;
    my $begin = $change->(op => 'begin', name => $name, size => length($bytes), folder => $folder // 'root',
        (defined($variantOf) ? (variantOf => $variantOf) : ()));
    return $begin if ($begin->{error});
    for (my $offset = 0; $offset < length($bytes); $offset += 65536) {
        my $reply = $call->({ op => 'chunk', upload => $begin->{upload}, offset => $offset,
            data => encode_base64(substr($bytes, $offset, 65536), '') });
        die $reply->{error} if ($reply->{error});
        is($reply->{received}, $offset + length(substr($bytes, $offset, 65536)), 'bounded upload chunk confirmed');
    }
    my $finish = $change->(op => 'finish', upload => $begin->{upload});
    $call->({op => 'cancel', upload => $begin->{upload}}) if ($finish->{error});
    return $finish;
};
my $oldToken = $state->{token};
my $reply = $change->(op => 'mkdir', name => 'Bilder', parent => 'root');
ok(!$reply->{error}, 'create folder');
my $folder = $state->{folders}[0]{id};
$reply = $change->(op => 'mkdir', name => 'Solar', parent => $folder);
ok(!$reply->{error}, 'create nested folder');
my $subfolder = $state->{folders}[1]{id};
like($call->({op => 'mkdir', token => $oldToken, name => 'stale', parent => 'root'})->{error}, qr/geaendert/, 'stale catalog rejected');
like($change->(op => 'folder', id => $folder, name => 'Bilder', parent => $subfolder)->{error}, qr/zyklus/, 'folder cycles refused');
like($change->(op => 'mkdir', name => 'Bilder', parent => 'root')->{error}, qr/bereits/, 'duplicate sibling names refused');
like($change->(op => 'rmdir', id => $folder)->{error}, qr/leere/, 'nonempty folder refused');
like($change->(op => 'mkdir', name => '../outside', parent => 'root')->{error}, qr/Ordnername/, 'folder path traversal refused');
my $png = "\x89PNG\r\n\x1a\n" . ('x' x 30);
$reply = $upload->('Solar.png', $png, $subfolder);
ok(!$reply->{error}, 'image upload succeeds');
my $image = $state->{assets}[0];
ok(defined($image->{uploadedAt}) && abs(time() - $image->{uploadedAt}) < 60, 'new image records upload timestamp');
is($image->{folder}, $subfolder, 'upload goes directly to selected folder');
like($image->{href}, qr{\Amedia/[0-9a-f]{32}\.png\z}, 'image retains compatible stable path');
ok(-f "$root/www/fhem-cms/CMS/$image->{href}", 'image stored in media folder');
$defs{CMS} = {TYPE => 'FHEMCMS'};
$FW_chash = {FD => 1};
$FW_headerlines = '';
@buffers = ();
my @imageResponse = FHEMCMS_AssetImage("/fhemcms-images/CMS/$image->{id}");
ok(!defined($imageResponse[0]), 'authorized image uses asynchronous response');
like($buffers[0], qr{Content-Type: image/png\r\n}, 'image endpoint sets the exact content type');
like($buffers[0], qr{Content-Disposition: inline\r\n}, 'image can be displayed inline');
like($buffers[0], qr{X-Content-Type-Options: nosniff\r\n}, 'image response forbids MIME sniffing');
like($buffers[0], qr{Content-Security-Policy: sandbox\r\n}, 'image response is sandboxed');
FHEMCMS_AssetDownloadChunk($FW_chash);
is($buffers[1], $png, 'image endpoint streams the original bytes');
FHEMCMS_AssetDownloadChunk($FW_chash);
ok(!exists($FW_chash->{'.fhemcmsAsset'}), 'image stream closes at EOF');
$authorized = 0;
@imageResponse = FHEMCMS_AssetImage("/fhemcms-images/CMS/$image->{id}");
like($imageResponse[1], qr/nicht verfuegbar/, 'unauthorized image request is refused');
$authorized = 1;
@imageResponse = FHEMCMS_AssetImage('/fhemcms-images/CMS/../../etc/passwd');
like($imageResponse[1], qr/nicht verfuegbar/, 'image path traversal is refused');
@imageResponse = FHEMCMS_AssetImage('/fhemcms-images/CMS/' . ('0' x 32));
like($imageResponse[1], qr/nicht verfuegbar/, 'missing image is refused');
@imageResponse = FHEMCMS_AssetImage("/fhemcms-images/Unknown/$image->{id}");
like($imageResponse[1], qr/nicht verfuegbar/, 'unknown CMS device is refused');
$reply = $upload->('Duplicate.png', $png, 'root');
ok($reply->{duplicate}, 'identical image reuses existing asset');
is(scalar(@{$state->{assets}}), 1, 'deduplication keeps one record');
my $href = $image->{href};
$reply = $change->(op => 'move', id => $image->{id}, name => 'Umbenannt.png', folder => 'root');
ok(!$reply->{error}, 'rename and move asset');
is($state->{assets}[0]{href}, $href, 'move and rename keep widget URL unchanged');
like($change->(op => 'move', id => $image->{id}, name => 'Wrong.svg', folder => 'root')->{error}, qr/Dateiendung/, 'rename cannot change type');
my $variant = $upload->('Variante.png', $png . 'variant', 'root', $image->{id});
ok(!$variant->{error}, 'upload image variant');
my $variant_id = $variant->{selected};
my ($variant_entry) = grep { $_->{id} eq $variant_id } @{$state->{assets}};
is($variant_entry->{variantOf}, $image->{id}, 'variant refers to original');
like($upload->('Kopie.png', $png, 'root', $image->{id})->{error}, qr/identisch/, 'duplicate variant rejected');
like($change->(op => 'move', id => $variant_id, name => 'Variante.png', folder => $folder)->{error},
    qr/getrennt/, 'variant cannot move away from original');
ok(!$change->(op => 'move', id => $image->{id}, name => 'Umbenannt.png', folder => $folder)->{error},
    'moving original moves its variants');
($variant_entry) = grep { $_->{id} eq $variant_id } @{$state->{assets}};
is($variant_entry->{folder}, $folder, 'variant follows original folder');
ok(!$change->(op => 'delete', id => $image->{id})->{error}, 'original can be deleted');
($variant_entry) = grep { $_->{id} eq $variant_id } @{$state->{assets}};
ok(!exists($variant_entry->{variantOf}), 'variant becomes independent on original deletion');
ok(!$change->(op => 'delete', id => $variant_id)->{error}, 'independent variant can be deleted');
$reply = $upload->('Umbenannt.png', $png, 'root');
$image = (grep { $_->{id} eq $reply->{selected} } @{$state->{assets}})[0];
like($upload->('x.png', 'not an actual image at all')->{error}, qr/Bildformat/, 'image signatures checked');
like($upload->('x.pdf', 'not an actual PDF')->{error}, qr/PDF/, 'PDF signatures checked');
like($upload->('x.docx', 'not an actual ZIP document')->{error}, qr/Archiv/, 'Office archive signature checked');
like($upload->('x.doc', 'not an OLE document')->{error}, qr/Office/, 'legacy Office signature checked');
for my $ext (qw(pdf doc docx xls xlsx ppt pptx odt ods odp txt csv)) {
    my $bytes = $ext eq 'pdf' ? "%PDF-1.7\n$ext" : $ext =~ /\A(?:doc|xls|ppt)\z/
        ? "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1$ext" : $ext =~ /\A(?:txt|csv)\z/ ? "Test $ext\n"
        : "PK\x03\x04$ext";
    $reply = $upload->("example.$ext", $bytes, $folder);
    ok(!$reply->{error}, "$ext upload succeeds");
    my ($document) = grep { $_->{id} eq $reply->{selected} } @{$state->{assets}};
    ok(!$document->{image}, "$ext is a document, never an image");
    like($document->{href}, qr{\A\.\./\.\./fhemcms-assets/CMS/[0-9a-f]{32}\z}, "$ext uses safe download endpoint");
    ok(-f "$dir/assets/$document->{file}", "$ext is stored outside web root");
}
my ($pdf) = grep { $_->{name} eq 'example.pdf' } @{$state->{assets}};
my $large = "%PDF-1.7\n" . ('a' x 150000);
$reply = $upload->('large.pdf', $large);
ok(!$reply->{error}, 'document uploads in multiple bounded chunks');
like($change->(op => 'begin', name => 'too-big.pdf', size => 20971521, folder => 'root')->{error}, qr/groesse/, 'per-document limit enforced before upload');
my $policy = $json->decode($json->encode($state->{policy}));
$policy->{types}{pdf} = JSON::PP::false;
$reply = $change->(op => 'policy', policy => $policy);
ok(!$reply->{error}, 'administration disables type');
like($upload->('disabled.pdf', '%PDF-1.7 new')->{error}, qr/gesperrt/, 'disabled type blocked');
ok(grep($_->{id} eq $pdf->{id}, @{$state->{assets}}), 'existing disabled-type document retained');
$policy->{types}{epub} = JSON::PP::true;
ok(!$change->(op => 'policy', policy => $policy)->{error}, 'additional passive type enabled');
ok(!$upload->('Book.epub', "PK\x03\x04example book")->{error}, 'additional type can be uploaded');
for my $ext (qw(html svgz xml js sh exe php docm)) {
    my $bad = $json->decode($json->encode($policy));
    $bad->{types}{$ext} = JSON::PP::true;
    like($change->(op => 'policy', policy => $bad)->{error}, qr/Dateityp/, "active $ext cannot be enabled");
}
$policy->{totalBytes} = 100;
$policy->{documentBytes} = 50;
$policy->{imageBytes} = 50;
ok(!$change->(op => 'policy', policy => $policy)->{error}, 'limits configurable below existing usage without deleting assets');
like($upload->('small.txt', 'new')->{error}, qr/Gesamtspeicher/, 'total quota enforced');
$policy->{totalBytes} = 524288000; $policy->{documentBytes} = 20971520; $policy->{imageBytes} = 3145728;
$policy->{types}{pdf} = JSON::PP::true;
ok(!$change->(op => 'policy', policy => $policy)->{error}, 'restore limits');
my $legacyPolicy = $json->decode($json->encode($policy));
$legacyPolicy->{types}{png} = JSON::PP::false;
ok(!$change->(op => 'policy', policy => $legacyPolicy)->{error}, 'disable legacy image type too');
like(FHEMCMS_StoreMedia('CMS', encode_base64($png . 'other', '')), qr/gesperrt/, 'legacy image endpoint cannot bypass type policy');
ok(!$change->(op => 'policy', policy => $policy)->{error}, 'restore image type');
my $session = $change->(op => 'begin', name => 'interrupted.txt', folder => 'root', size => 10);
like($call->({op => 'chunk', upload => $session->{upload}, offset => 3, data => encode_base64('a','')})->{error}, qr/Uploadblock/, 'out-of-order chunk refused');
like($change->(op => 'finish', upload => $session->{upload})->{error}, qr/unvollstaendig/, 'incomplete upload refused');
ok($call->({op => 'cancel', upload => $session->{upload}})->{cancelled}, 'cancel removes upload');
ok(!keys(%FHEMCMS_ASSET_UPLOADS), 'no upload handles leak');
my $legacy = 'b' x 32 . '.gif';
write_bytes("$root/www/fhem-cms/CMS/media/$legacy", 'GIF89a' . ('x' x 40));
$state = $call->({op => 'list'});
ok(grep($_->{file} eq $legacy, @{$state->{assets}}), 'existing Textwidget media discovered without migration');
my $textWidget = { id => 'text', type => 'text', html => "<p><img src=\"$href\"> <a href=\"$pdf->{href}\">PDF</a></p>",
    grid => { col => 1, row => 2, w => 4, h => 4 } };
my $linkWidget = { id => 'links', type => 'fhem-link', grid => { col => 5, row => 2, w => 4, h => 4 }, links => [
    { id => 'link', kind => 'asset', asset => $pdf->{href}, text => 'Dokument',
        showText => JSON::PP::true, textPosition => 'above', target => 'self', image => $href,
        grid => {col => 1, row => 1, w => 4, h => 3} },
] };
push(@{$config->{pages}[0]{widgets}}, $textWidget, $linkWidget);
is(FHEMCMS_ValidateConfig($config, 5), undef, 'backend accepts document links in Textwidget and LinkWidget');
write_bytes("$dir/config.json", $json->encode($config));
write_bytes("$dir/draft.json", $json->encode($config));
$reply = $call->({op => 'usage', id => $image->{id}});
is(scalar(@{$reply->{usage}}), 4, 'image references found in both widgets and Live/Entwurf');
is($reply->{usage}[0]{page}, 'start', 'usage names page');
is($reply->{usage}[0]{widget}, 'text', 'usage names widget');
$reply = $change->(op => 'delete', id => $pdf->{id});
like($reply->{error}, qr/verwendet/, 'used document cannot be deleted even without frontend usage check');
is(scalar(@{$reply->{usage}}), 4, 'blocked deletion returns all locations');
ok(-f "$dir/assets/$pdf->{file}", 'blocked deletion leaves file untouched');
my $background_config = $json->decode($initial);
$background_config->{theme} = 'liquid-glass';
$background_config->{pages}[0]{background} = $href;
$background_config->{settings}{sharedBackground} = JSON::PP::true;
is(FHEMCMS_ValidateConfig($background_config, 5), undef, 'backend accepts liquid glass background');
for my $theme ('oled-black', 'catppuccin-mocha') {
    $background_config->{theme} = $theme;
    is(FHEMCMS_ValidateConfig($background_config, 5), undef, "backend accepts $theme with background");
    my $legacy_config = FHEMCMS_DefaultConfig();
    $legacy_config->{theme} = $theme;
    like(FHEMCMS_ValidateConfig($legacy_config, 4), qr/Ungueltiges Theme/, "schema 4 rejects $theme");
}
$background_config->{theme} = 'liquid-glass';
for my $key ('liquidIntensity', 'liquidTransparency') {
    for my $value (0, 47, 100) {
        $background_config->{settings}{$key} = $value;
        is(FHEMCMS_ValidateConfig($background_config, 5), undef, "$key accepts $value");
    }
    for my $value (-1, 101, 1.5, 'invalid', JSON::PP::true, undef) {
        $background_config->{settings}{$key} = $value;
        like(FHEMCMS_ValidateConfig($background_config, 5), qr/$key/, "$key rejects invalid value");
    }
    delete($background_config->{settings}{$key});
}
write_bytes("$dir/config.json", $json->encode($background_config));
write_bytes("$dir/draft.json", $json->encode($background_config));
$reply = $call->({op => 'usage', id => $image->{id}});
is(scalar(@{$reply->{usage}}), 2, 'background usage found in live and draft');
is($reply->{usage}[0]{title}, 'Seitenhintergrund', 'background usage is identified');
like($change->(op => 'delete', id => $image->{id})->{error}, qr/verwendet/, 'background image cannot be deleted');
for my $invalid ('../outside.png', 'https://example.test/x', "media/$legacy?x", 'media/a.svg', '') {
    $background_config->{pages}[0]{background} = $invalid;
    like(FHEMCMS_ValidateConfig($background_config, 5), qr/Hintergrundbild/, 'unsafe background is rejected');
}
$background_config->{pages}[0]{background} = $href;
$background_config->{settings}{sharedBackground} = 1;
like(FHEMCMS_ValidateConfig($background_config, 5), qr/sharedBackground/, 'shared background must be boolean');
$background_config->{pages}[0]{background} = { href => $href };
write_bytes("$dir/draft.json", $json->encode($background_config));
like($change->(op => 'delete', id => $image->{id})->{error}, qr/Hintergrundbild/,
    'malformed background fails closed during usage check');
write_bytes("$dir/config.json", $initial);
write_bytes("$dir/draft.json", $initial);
my $slideshow = $json->decode($initial);
is(FHEMCMS_ValidateSlideshowSource({ mode => 'files', ids => [], order => 'manual' }),
    undef, 'empty file selection is valid');
is(FHEMCMS_ValidateSlideshowSource({ mode => 'folder', folder => 'root', order => 'date' }),
    undef, 'root folder selection is valid');
for my $invalid (
    { mode => 'files', ids => [$image->{id}, $image->{id}], order => 'manual' },
    { mode => 'files', ids => [], order => 'manual', extra => 1 },
    { mode => 'files', ids => [1], order => 'manual' },
    { mode => 'folder', folder => 'root', order => 'manual' },
    { mode => 'folder', folder => '../invalid', order => 'name' },
    { mode => 'folder', folder => 'root', order => 'name', ids => [] },
    { mode => 'files', ids => [], order => 'unexpected' },
) {
    like(FHEMCMS_ValidateSlideshowSource($invalid), qr/Slideshow/, 'invalid slideshow source rejected');
}
push(@{$slideshow->{pages}[0]{widgets}}, {
    id => 'slideshow', type => 'fhem-slideshow',
    source => { mode => 'files', ids => [$image->{id}], order => 'manual' },
});
write_bytes("$dir/draft.json", $json->encode($slideshow));
$reply = $change->(op => 'delete', id => $image->{id});
like($reply->{error}, qr/verwendet/, 'slideshow image ID is protected in draft');
is($reply->{usage}[0]{widget}, 'slideshow', 'image usage identifies slideshow');
ok(-f "$root/www/fhem-cms/CMS/$href", 'slideshow image remains on disk');
write_bytes("$dir/config.json", $json->encode($slideshow));
write_bytes("$dir/draft.json", $initial);
like($change->(op => 'delete', id => $image->{id})->{error}, qr/verwendet/,
    'slideshow image ID is protected in live');
$slideshow->{pages}[0]{widgets}[0]{source} = { mode => 'folder', folder => $subfolder, order => 'name' };
write_bytes("$dir/config.json", $json->encode($slideshow));
write_bytes("$dir/draft.json", $initial);
$reply = $change->(op => 'rmdir', id => $subfolder);
like($reply->{error}, qr/verwendet/, 'slideshow source folder is protected in live');
is($reply->{usage}[0]{widget}, 'slideshow', 'folder usage identifies slideshow');
write_bytes("$dir/config.json", $initial);
write_bytes("$dir/draft.json", $json->encode($slideshow));
like($change->(op => 'rmdir', id => $subfolder)->{error}, qr/verwendet/,
    'slideshow source folder is protected in draft');
my $folder_image = $upload->('Dynamisch.png', $png . 'folder', $subfolder);
ok(!$folder_image->{error}, 'image can be uploaded to a referenced folder');
ok(!$change->(op => 'delete', id => $folder_image->{selected})->{error},
    'referencing a folder does not prevent deleting its dynamic contents');
like($change->(op => 'rmdir', id => $subfolder)->{error}, qr/verwendet/,
    'source folder remains protected after its last image is deleted');
$slideshow->{pages}[0]{widgets}[0]{source} = { mode => 'files', ids => ['../invalid'], order => 'manual' };
write_bytes("$dir/draft.json", $json->encode($slideshow));
like($change->(op => 'delete', id => $image->{id})->{error}, qr/Slideshow-Dateiauswahl/,
    'malformed slideshow source fails closed for deletion');
like($change->(op => 'rmdir', id => $subfolder)->{error}, qr/verwendet|Slideshow-Dateiauswahl/,
    'malformed slideshow source fails closed for folder deletion');
write_bytes("$dir/config.json", $initial);
write_bytes("$dir/draft.json", $initial);
$reply = $change->(op => 'delete', id => $image->{id});
ok(!$reply->{error}, 'unreferenced image can be deleted');
ok(!-e "$root/www/fhem-cms/CMS/$href", 'file removed only from Assetmanager deletion');
$reply = $change->(op => 'delete', id => $pdf->{id});
ok(!$reply->{error}, 'unreferenced document can be deleted');
ok(!-e "$dir/assets/$pdf->{file}", 'document file removed');
ok(!$change->(op => 'rmdir', id => $subfolder)->{error}, 'empty subfolder can be removed');
my $loaded = $call->({op => 'list'});
is_deeply($loaded, $state, 'catalog reload retains all metadata and policy');
my ($catalog) = FHEMCMS_AssetLoad('CMS');
my $legacyCatalog = $json->decode($json->encode($catalog));
delete($_->{uploadedAt}) for @{$legacyCatalog->{assets}};
FHEMCMS_AssetSave($dir, $legacyCatalog);
my ($legacyLoaded) = FHEMCMS_AssetLoad('CMS');
ok(!grep(exists($_->{uploadedAt}), @{$legacyLoaded->{assets}}), 'legacy assets remain undated instead of guessing');
for my $invalid (-1, 1.5, '123', undef, 253402300800) {
    my $bad = $json->decode($json->encode($legacyCatalog));
    $bad->{assets}[0]{uploadedAt} = $invalid;
    FHEMCMS_AssetSave($dir, $bad);
    my $success = eval { FHEMCMS_AssetLoad('CMS'); 1 };
    my $error = $@;
    ok(!$success && $error =~ /Uploadzeitpunkt/, 'invalid timestamp is rejected');
}
FHEMCMS_AssetSave($dir, $catalog);
is_deeply($call->({op => 'list'}), $state, 'catalog restored after timestamp checks');
my $oversized = $json->decode($json->encode($catalog));
$oversized->{assets} = [map { +{%{$catalog->{assets}[0]}, name => chr(0x1f600) x 180 . '.pdf'} } 1..2000];
eval { FHEMCMS_AssetSave($dir, $oversized); };
like($@, qr/1 MiB Metadaten/, 'oversized UTF-8 metadata rejected before creating unreadable catalog');
is_deeply($call->({op => 'list'}), $state, 'catalog size failure preserves prior state');
my ($doc) = grep { !$_->{image} } @{$state->{assets}};
$defs{CMS} = {TYPE => 'FHEMCMS'};
$FW_chash = {FD => 1};
$FW_headerlines = "X-FHEM-csrfToken: test\r\n";
@buffers = ();
@imageResponse = FHEMCMS_AssetImage("/fhemcms-images/CMS/$doc->{id}");
like($imageResponse[1], qr/nicht verfuegbar/, 'documents cannot be served through the image endpoint');
my @download = FHEMCMS_AssetDownload("/fhemcms-assets/CMS/$doc->{id}");
ok(!defined($download[0]), 'download uses asynchronous response');
like($buffers[0], qr{Content-Type: application/octet-stream}, 'documents never execute as web content');
like($buffers[0], qr{Content-Disposition: attachment}, 'document download attachment');
like($buffers[0], qr{X-Content-Type-Options: nosniff}, 'download disallows sniffing');
like($buffers[0], qr{Content-Security-Policy: sandbox}, 'download sandbox header');
FHEMCMS_AssetDownloadChunk($FW_chash);
ok(length($buffers[1]) <= 65536, 'download emits bounded chunks');
FHEMCMS_AssetDownloadChunk($FW_chash);
ok(!exists($FW_chash->{'.fhemcmsAsset'}), 'download handle closes at EOF');
my ($bigDoc) = grep { $_->{name} eq 'large.pdf' } @{$state->{assets}};
$FW_chash = {FD => 1}; @buffers = ();
FHEMCMS_AssetDownload("/fhemcms-assets/CMS/$bigDoc->{id}");
for (1..4) { FHEMCMS_AssetDownloadChunk($FW_chash); }
is(length($buffers[1]), 65536, 'large download first block bounded to 64 KiB');
is(length($buffers[2]), 65536, 'large download next block bounded too');
is(join('', @buffers[1..3]), $large, 'large download bytes preserved exactly without reading entire file at once');
ok(!exists($FW_chash->{'.fhemcmsAsset'}), 'large download cleans up after EOF');
$authorized = 0;
@download = FHEMCMS_AssetDownload("/fhemcms-assets/CMS/$doc->{id}");
like($download[1], qr/nicht verfuegbar/, 'unauthorized download blocked');
@download = FHEMCMS_AssetDownload('/fhemcms-assets/CMS/../../etc/passwd');
like($download[1], qr/nicht verfuegbar/, 'download traversal blocked');
ok(@logs > 0, 'failures logged without upload content');
write_bytes("$dir/draft.json", 'not valid json with private content');
like($change->(op => 'delete', id => $doc->{id})->{error}, qr/JSON/, 'deletion fails closed when usage cannot be checked');
ok(-f "$dir/assets/$doc->{file}", 'invalid config does not lose asset');
ok(!grep(index(join(' ', @{$_}), 'private content') >= 0, @logs), 'parser error logs never include uploaded/config contents');
write_bytes("$dir/draft.json", $initial);
ok($state->{policy}{types}{webp}, 'new catalogs allow WebP by default');
my $webp = decode_base64('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA');
my $oldPolicy = $json->decode($json->encode($state->{policy}));
delete($oldPolicy->{types}{webp});
ok(!$change->(op => 'policy', policy => $oldPolicy)->{error}, 'existing policy without WebP remains valid');
ok(!exists($call->({op => 'list'})->{policy}{types}{webp}), 'legacy policy is not changed on load');
ok($upload->('test.webp', $webp)->{error}, 'legacy policy blocks WebP upload until explicitly enabled');
$oldPolicy->{types}{webp} = JSON::PP::true;
ok(!$change->(op => 'policy', policy => $oldPolicy)->{error}, 'WebP can be explicitly enabled');
$reply = $upload->('test.webp', $webp);
ok(!$reply->{error}, 'WebP image upload succeeds');
my ($webpAsset) = grep { $_->{id} eq $reply->{selected} } @{$state->{assets}};
like($webpAsset->{href}, qr{\Amedia/[0-9a-f]{32}\.webp\z}, 'WebP uses stable media reference');
ok($webpAsset->{image}, 'WebP is classified as an image');
@buffers = ();
$FW_chash = {FD => 1};
$authorized = 1;
@imageResponse = FHEMCMS_AssetImage("/fhemcms-images/CMS/$webpAsset->{id}");
ok(!defined($imageResponse[0]), 'WebP is streamed asynchronously');
like($buffers[0], qr{Content-Type: image/webp\r\n}, 'WebP response declares correct MIME type');
FHEMCMS_AssetDownloadChunk($FW_chash);
is($buffers[1], $webp, 'WebP stream preserves bytes');
FHEMCMS_AssetDownloadChunk($FW_chash);
like($upload->('bad.webp', 'RIFF' . pack('V', 16) . 'WEBPVP8L' . pack('V', 4) . 'no')->{error},
    qr/Bildformat/, 'WebP with incorrect RIFF size is rejected');
like($upload->('bad.webp', 'RIFF' . pack('V', 16) . 'WEBPVP8L' . pack('V', 100) . 'test')->{error},
    qr/Bildformat/, 'WebP with first chunk extending past the container is rejected');
my $withWebp = $json->decode($initial);
$withWebp->{pages}[0]{background} = $webpAsset->{href};
is(FHEMCMS_ValidateConfig($withWebp, 5), undef, 'WebP background is schema-valid');
my ($beforeWebpImport, $beforeWebpError) = FHEMCMS_ReadVersion5State($dir, 1);
is($beforeWebpError, undef, 'configuration state before WebP JSON roundtrip is readable');
my $webpJson = $json->encode($withWebp);
is(FHEMCMS_WriteVersion5Draft($dir, $json->decode($webpJson), $beforeWebpImport->{token}, 1), undef,
    'JSON-imported WebP background saves as a draft');
my ($afterWebpImport, $afterWebpError) = FHEMCMS_ReadVersion5State($dir, 1);
is($afterWebpError, undef, 'WebP draft is readable after JSON import');
is_deeply($afterWebpImport->{draft}, $withWebp, 'JSON roundtrip preserves the WebP reference');
is_deeply($afterWebpImport->{live}, $beforeWebpImport->{live}, 'WebP JSON import does not publish');
like($change->(op => 'delete', id => $webpAsset->{id})->{error}, qr/verwendet/,
    'referenced WebP background is protected from deletion');
write_bytes("$dir/draft.json", $initial);
ok(!$change->(op => 'delete', id => $webpAsset->{id})->{error}, 'unreferenced WebP can be deleted');

my $svg = qq{<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!-- Logo -->\n}
    . qq{<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n}
    . qq{<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" }
    . qq{xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 8 8">}
    . qq{<metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><cc:Work xmlns:cc="http://creativecommons.org/ns#"/></rdf:RDF></metadata>}
    . qq{<style><![CDATA[.a{fill:url(#g)}]]></style><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>}
    . qq{<path class="a" d="M0 0h8v8H0z"/><use xlink:href="#g"/><text x="1" y="5">K\xc3\xbcche</text>}
    . qq{<image width="1" height="1" href="data:image/png;base64,iVBORw0KGgo="/></svg>\n};
ok(FHEMCMS_AssetSvgSafe($svg), 'a passive SVG with gradients, text, metadata and an embedded raster image is accepted');
$reply = $upload->('Logo.svg', $svg);
ok(!$reply->{error}, 'SVG upload succeeds by default');
my ($svgAsset) = grep { $_->{id} eq $reply->{selected} } @{$state->{assets}};
ok($svgAsset->{image} && $svgAsset->{href} =~ m{\Amedia/[0-9a-f]{32}\.svg\z}, 'SVG is an image asset with a stable image reference');
(my $svgFile = $svgAsset->{href}) =~ s{\Amedia/}{};
ok(!-e "$root/www/fhem-cms/CMS/media/$svgFile" && -f "$dir/assets/$svgFile",
    'SVG is stored outside the FHEMWEB document root');
$FW_chash = {FD => 1};
@buffers = ();
my @svgResponse = FHEMCMS_AssetImage("/fhemcms-images/CMS/$svgAsset->{id}");
ok(!defined($svgResponse[0]) && $buffers[0] =~ m{Content-Type: image/svg\+xml\r\n}
    && $buffers[0] =~ /Content-Security-Policy: sandbox\r\n/ && $buffers[0] =~ /X-Content-Type-Options: nosniff\r\n/,
    'SVG is only served through the sandboxed image route with a fixed type');
FHEMCMS_AssetDownloadChunk($FW_chash);
is($buffers[1], $svg, 'SVG stream preserves bytes');
FHEMCMS_AssetDownloadChunk($FW_chash);
my $assetCount = scalar(@{$state->{assets}});
my %unsafeSvg = (
    'script element' => '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    'event attribute' => '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><path d="M0 0"/></svg>',
    'event attribute after slash' => '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/onclick="alert(1)"/></svg>',
    'script link' => '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><path d="M0 0"/></a></svg>',
    'foreign content' => '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><b>x</b></foreignObject></svg>',
    'XHTML namespace prefix' => '<svg xmlns="http://www.w3.org/2000/svg"><x:script xmlns:x="http://www.w3.org/1999/xhtml">alert(1)</x:script></svg>',
    'rebound metadata prefix' => '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.w3.org/1999/xhtml"><inkscape:script>alert(1)</inkscape:script></svg>',
    'character reference in namespace' => '<svg xmlns="http://www.w3.org/2000/svg" xmlns:rdf="http://www.w3.org/1999/xhtm&#108;"><rdf:script>alert(1)</rdf:script></svg>',
    'element in a prefixed SVG namespace' => '<svg xmlns="http://www.w3.org/2000/svg" xmlns:svg="http://www.w3.org/2000/svg"><svg:script>alert(1)</svg:script></svg>',
    'animation' => '<svg xmlns="http://www.w3.org/2000/svg"><set attributeName="href" to="x"/><path d="M0 0"/></svg>',
    'external use' => '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.example/x.svg#a"/></svg>',
    'unquoted external use' => '<svg xmlns="http://www.w3.org/2000/svg"><use xlink:href=https://evil.example/x.svg#a /></svg>',
    'nested SVG data image' => '<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/svg+xml;base64,AAAA"/></svg>',
    'external image' => '<svg xmlns="http://www.w3.org/2000/svg"><image href="http://192.168.1.1/x.png"/></svg>',
    'style import' => '<svg xmlns="http://www.w3.org/2000/svg"><style>@import "https://evil.example/x.css";</style><path d="M0 0"/></svg>',
    'external paint' => '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(https://evil.example/x)" d="M0 0"/></svg>',
    'escaped style' => '<svg xmlns="http://www.w3.org/2000/svg"><style>a{background:\75rl(x)}</style><path d="M0 0"/></svg>',
    'entity declaration' => '<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>',
    'stylesheet instruction' => '<?xml version="1.0"?><?xml-stylesheet href="x.xsl"?><svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>',
    'foreign encoding' => '<?xml version="1.0" encoding="UTF-7"?><svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>',
    'base override' => '<svg xmlns="http://www.w3.org/2000/svg" xml:base="https://evil.example/"><path d="M0 0"/></svg>',
    'HTML wrapper' => '<html><body><svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg></body></html>',
    'invalid UTF-8' => "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/>\xff</svg>",
    'NUL byte' => "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/>\x00</svg>",
);
for my $kind (sort keys %unsafeSvg) {
    ok(!FHEMCMS_AssetSvgSafe($unsafeSvg{$kind}), "SVG check rejects: $kind");
}
like($upload->('Active.svg', $unsafeSvg{'script element'})->{error}, qr/aktive oder externe Inhalte/,
    'an SVG with a script is rejected when the upload is finished');
is(scalar(@{$state->{assets}}), $assetCount, 'a rejected SVG is not added to the catalog');
opendir(my $storeDir, "$dir/assets") or die $!;
my @storeFiles = grep { !/\A\.\.?\z/ } readdir($storeDir);
closedir($storeDir);
is(scalar(grep { /\.upload\z/ || /\.svg\z/ && $_ ne $svgFile } @storeFiles), 0, 'a rejected SVG leaves no file behind');
like($change->(op => 'begin', name => 'Huge.svg', size => 1048577, folder => 'root')->{error}, qr/1 MiB/,
    'SVG size is bounded before the upload starts');
like($change->(op => 'begin', name => 'Variant.png', size => 40, folder => $svgAsset->{folder}, variantOf => $svgAsset->{id})->{error},
    qr/keine Bildvarianten/, 'SVG images cannot have raster variants');
like($change->(op => 'begin', name => 'packed.svgz', size => 40, folder => 'root')->{error}, qr/gesperrt/,
    'compressed SVG stays blocked');
my $withSvg = $json->decode($initial);
$withSvg->{pages}[0]{background} = $svgAsset->{href};
is(FHEMCMS_ValidateConfig($withSvg, 5), undef, 'SVG background is schema-valid');
write_bytes("$dir/draft.json", $json->encode($withSvg));
like($change->(op => 'delete', id => $svgAsset->{id})->{error}, qr/verwendet/, 'referenced SVG is protected from deletion');
write_bytes("$dir/draft.json", $initial);

@timers = ();
is(FHEMCMS_AssetImport('CMS', 'device-icons', 'grafana.svg', 'svg',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><circle cx="2" cy="2" r="2"/></svg>'), undef,
    'the server can import a checked SVG into a named folder');
is(FHEMCMS_AssetImport('CMS', 'Device-Icons', 'omv.png', 'png', "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" . ("\x01" x 60)), undef,
    'the server can import a PNG into the same folder regardless of case');
$state = $call->({op => 'list'});
my @iconFolders = grep { lc($_->{name}) eq 'device-icons' } @{$state->{folders}};
is(scalar(@iconFolders), 1, 'the import folder is created once directly below the root folder');
is($iconFolders[0]{parent}, 'root', 'the import folder is a root folder');
my %imported = map { $_->{name} => $_ } grep { $_->{folder} eq $iconFolders[0]{id} } @{$state->{assets}};
is_deeply([sort keys %imported], ['grafana.svg', 'omv.png'], 'imported images appear in the asset catalog');
ok($imported{'omv.png'}{image} && -f "$root/www/fhem-cms/CMS/$imported{'omv.png'}{href}"
    && $imported{'grafana.svg'}{href} =~ /\.svg\z/ && defined($imported{'grafana.svg'}{uploadedAt}),
    'imported images follow the regular asset storage rules');
like(FHEMCMS_AssetImport('CMS', 'device-icons', 'copy.png', 'png', "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" . ("\x01" x 60)),
    qr/bereits vorhanden/, 'an identical image is not imported twice');
like(FHEMCMS_AssetImport('CMS', 'device-icons', 'bad.svg', 'svg', $unsafeSvg{'event attribute'}), qr/ungueltig/,
    'the import checks SVG content itself');
like(FHEMCMS_AssetImport('CMS', 'device-icons', 'bad.png', 'png', 'GIF89a' . ('x' x 80)), qr/ungueltig/,
    'the import checks the PNG signature');
like(FHEMCMS_AssetImport('CMS', '../outside', 'x.png', 'png', "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" . ("\x02" x 60)), qr/Ungueltiger Import/,
    'the import rejects path-like folder names');
like(FHEMCMS_AssetImport('CMS', 'device-icons', 'x.gif', 'gif', 'GIF89a'), qr/Ungueltiger Import/, 'the import only accepts PNG and SVG');
my $pending = $change->(op => 'begin', name => 'Later.png', size => length($png), folder => 'root');
like(FHEMCMS_AssetImport('CMS', 'device-icons', 'plex.png', 'png', "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" . ("\x03" x 60)), qr/Upload laeuft/,
    'the import does not change the catalog while a browser upload is running');
$call->({op => 'cancel', upload => $pending->{upload}});
my $noSvg = $json->decode($json->encode($state->{policy}));
$noSvg->{types}{svg} = JSON::PP::false;
ok(!$change->(op => 'policy', policy => $noSvg)->{error}, 'administration can disable SVG');
like($upload->('Other.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><rect width="2" height="2"/></svg>')->{error},
    qr/gesperrt/, 'a disabled SVG type is blocked');
like(FHEMCMS_AssetImport('CMS', 'device-icons', 'plex.svg', 'svg',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 3"><rect width="3" height="3"/></svg>'), qr/gesperrt/,
    'the import respects a disabled type');
ok(!$call->({op => 'list'})->{policy}{types}{svg}, 'a disabled SVG type stays disabled after reloading the catalog');
my $preSvgCatalog = $json->decode(do { local $/; open(my $in, '<:raw', "$dir/assets.json") or die $!; <$in> });
delete($preSvgCatalog->{policy}{types}{svg});
write_bytes("$dir/assets.json", $json->encode($preSvgCatalog));
$state = $call->({op => 'list'});
ok($state->{policy}{types}{svg}, 'a catalog from before the SVG support allows SVG by default');
ok(!$change->(op => 'delete', id => $svgAsset->{id})->{error}, 'unreferenced SVG can be deleted');
ok(!-e "$dir/assets/$svgFile", 'deleting an SVG removes its file');
done_testing();
