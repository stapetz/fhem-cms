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
my $found = $json->decode($get->());
is_deeply($found->{installations}, [
    { root => 'tablet', pages => ['index.html', 'rooms/light.htm'] },
    { root => 'ftui', pages => ['index.html'] },
], 'discovers standard roots and nested pages without symlinks or resource folders');
is_deeply($json->decode($get->('custom'))->{installations},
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
done_testing();
