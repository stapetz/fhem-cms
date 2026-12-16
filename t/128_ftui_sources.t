use strict;
use warnings;
use Test::More;
use File::Path qw(make_path);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::PP ();

require './FHEM/01_FHEMCMS.pm';

my $tmp = tempdir(CLEANUP => 1);
$main::attr{global}{modpath} = $tmp;
my $www = File::Spec->catdir($tmp, 'www');
make_path("$www/tablet/rooms", "$www/tablet/js", "$www/ftui", "$www/custom");
for my $path ('tablet/index.html', 'tablet/rooms/light.htm', 'tablet/js/example.html',
              'ftui/index.html', 'custom/home.html') {
    open(my $fh, '>', "$www/$path") or die $!;
    print {$fh} '<html>fixture</html>';
    close($fh) or die $!;
}
symlink("$www/custom", "$www/tablet/linked") or die $!;
symlink("$www/custom/home.html", "$www/tablet/linked.html") or die $!;
my $json = JSON::PP->new->utf8;
my $get = sub { FHEMCMS_Get({ NAME => 'CMS' }, 'CMS', 'ftuisources', @_) };
my $installations = sub {
    my $value = $json->decode($_[0])->{installations};
    delete $_->{details} for @$value;
    return $value;
};
my $found = { installations => $installations->($get->()) };
is($json->decode($get->())->{installations}[0]{details}{'index.html'}{bytes},
    length('<html>fixture</html>'), 'file size metadata matches source bytes');
is_deeply($found->{installations}, [
    { root => 'tablet', pages => ['index.html', 'rooms/light.htm'] },
    { root => 'ftui', pages => ['index.html'] },
], 'discovers standard roots and nested pages without symlinks or resource folders');
is_deeply($installations->($get->('custom')),
    [{ root => 'custom', pages => ['home.html'] }], 'allows explicitly selected www directory');
for my $bad ('../custom', 'ftui/..', 'fhem-cms', 'FHEM-CMS', 'bad;command', '.hidden') {
    like($get->($bad), qr/Ungueltig/, "rejects unsafe root $bad");
}
like($get->('missing'), qr/nicht gefunden/, 'reports missing root');
like($get->('tablet', 'extra'), qr/optional/, 'rejects extra arguments');
symlink("$www/custom", "$www/ftui-link") or die $!;
like($get->('ftui-link'), qr/symbolischer Link/, 'rejects symlink root');
for my $index (1 .. 501) {
    open(my $fh, '>', "$www/custom/page$index.html") or die $!;
    close($fh) or die $!;
}
like($get->('custom'), qr/mehr als 500/, 'reports search limit rather than silently truncating');

our (%defs, %data, $FW_chash);
my $denied = '';
sub Authorized { return $_[2] ne $denied; }
$defs{Tablet} = { NAME => 'Tablet', TYPE => 'HTTPSRV',
    fhem => { directory => "$www/tablet", infix => 'ftui/' } };
$data{FWEXT}{'/ftui'}{deviceName} = 'Tablet';
$defs{iPad} = { NAME => 'iPad', TYPE => 'FUIP' };
$defs{Other} = { NAME => 'Other', TYPE => 'dummy' };
$defs{Outside} = { NAME => 'Outside', TYPE => 'HTTPSRV',
    fhem => { directory => $tmp, infix => 'outside' } };
$data{FWEXT}{'/outside'}{deviceName} = 'Outside';
my $devices = sub { FHEMCMS_Get({ NAME => 'CMS' }, 'CMS', 'ftuidevices', @_) };
my $list = $json->decode($devices->())->{devices};
is_deeply([map { $_->{name} } @$list], ['Outside', 'Tablet', 'iPad'], 'lists HTTPSRV and FUIP, not unrelated devices');
is_deeply($list->[1], {name => 'Tablet', type => 'HTTPSRV', status => 'available',
    root => 'tablet', route => 'ftui'}, 'maps registered HTTPSRV URL to actual directory');
is($list->[0]{reason}, 'UNSAFE_DEVICE_SOURCE', 'outside www reported without exposing path');
is($list->[2]{format}, 'FUIP', 'FUIP exposes its structured configuration importer');
is_deeply($installations->($get->('device', 'Tablet')),
    [{root => 'tablet', route => 'ftui', device => 'Tablet', pages => ['index.html', 'rooms/light.htm']}],
    'selected device searches its real directory and returns registered URL route');
is($defs{Tablet}{fhem}{infix}, 'ftui/', 'discovery does not modify HTTPSRV settings');
my $cwd = Cwd::getcwd();
chdir($tmp) or die $!;
{
    local $main::attr{global}{modpath} = '.';
    local $defs{Tablet}{fhem}{directory} = './www/tablet/';
    is($json->decode($get->('device', 'Tablet'))->{installations}[0]{route}, 'ftui',
        'supports the relative directory and URL alias of a normal FHEM HTTPSRV definition');
}
chdir($cwd) or die $!;
like($get->('device', 'iPad'), qr/fuipmigration/, 'FUIP cannot use directory importer');
like($get->('device', 'Outside'), qr/sicheres Verzeichnis/, 'outside directory rejected');
like($get->('device', 'Other'), qr/Kein unterstuetzter/, 'non-source device rejected');
like($get->('device', 'bad;command'), qr/Ungueltig/, 'invalid device rejected');
like($devices->('extra'), qr/keine Parameter/, 'device command validates arity');
$FW_chash = {};
$denied = 'Tablet';
ok(!grep({ $_->{name} eq 'Tablet' } @{$json->decode($devices->())->{devices}}),
    'device list respects FHEMWEB device permissions');
like($get->('device', 'Tablet'), qr/Zugriff/, 'selected-device scan rechecks permission');
$denied = '';
delete $data{FWEXT}{'/ftui'};
like($get->('device', 'Tablet'), qr/sicheres Verzeichnis/, 'inactive or conflicting route cannot be used');
ok(!exists($data{FWEXT}{'/ftui'}), 'discovery does not create an absent FWEXT registration');
$data{FWEXT}{'/ftui'}{deviceName} = 'Tablet';
$defs{Tablet}{fhem}{directory} = "$www/ftui-link";
like($get->('device', 'Tablet'), qr/sicheres Verzeichnis/, 'symlink source rejected');
make_path("$www/screens/panel");
$defs{Tablet}{fhem}{directory} = "$www/screens/panel";
is($json->decode($devices->())->{devices}[1]{root}, 'screens/panel', 'nested safe www directory supported');
$defs{Tablet}{fhem}{infix} = 'bad;command';
like($get->('device', 'Tablet'), qr/sicheres Verzeichnis/, 'unsafe route rejected');
done_testing();
