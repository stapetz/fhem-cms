use strict;
use warnings;
use Test::More;
use JSON::PP ();
require './FHEM/01_FHEMCMS.pm';
our (%defs, %data, $FW_chash);
our $denied = 0;
my @logs;
sub Authorized { return !$denied; }
sub Log3 { push @logs, [@_]; }
my $view = bless { reading => { device => 'Sensor', reading => 'temperature' },
    title => 'Temperature', content => 'value', password => 'must-not-export' }, 'FUIP::View::Reading';
my $cell = bless { posX => 0, posY => 1, width => 2, height => 1, views => [$view] }, 'FUIP::Cell';
my $page = bless { title => 'Living room', cells => [$cell] }, 'FUIP::Page';
$defs{iPad} = { NAME => 'iPad', TYPE => 'FUIP', pages => { home => $page },
    fhem => { infix => 'ipad/' } };
$view->{fuip} = $defs{iPad};
$view->{parent} = $cell;
$data{FWEXT}{'/ipad'} = { deviceName => 'iPad' };
my $get = sub { FHEMCMS_Get({ NAME => 'CMS' }, 'CMS', 'fuipmigration', @_) };
my $raw = $get->('iPad');
my $result = JSON::PP->new->utf8->decode($raw);
is($result->{format}, 'FUIP', 'structured FUIP format');
is($result->{route}, 'ipad', 'registered route only');
is($result->{pages}[0]{viewCount}, 1, 'view count');
is_deeply($result->{pages}[0]{cells}[0]{views}[0]{fields}{reading},
    { device => 'Sensor', reading => 'temperature' }, 'explicit binding preserved');
unlike($raw, qr/must-not-export|password|parent|fuip":/, 'no credentials, parent references or cycles exported');
is($view->{parent}, $cell, 'source object unchanged');
is($view->{reading}{reading}, 'temperature', 'source binding unchanged');
like($get->(), qr/erwartet/, 'arity checked');
like($get->('iPad', 'extra'), qr/erwartet/, 'extra arguments rejected');
like($get->('bad;cmd'), qr/Ungueltig/, 'command input rejected');
like($get->('missing'), qr/Kein FUIP/, 'unknown device explicit error');
{
    local $FW_chash = {};
    local $denied = 1;
    like($get->('iPad'), qr/Zugriff/, 'permission checked before extraction');
}
{
    local $view->{reading}{reading} = "bad\nreading";
    like($get->('iPad'), qr/abgelehnt/, 'control characters rejected');
    unlike($logs[-1][2], qr/bad|reading/, 'logs exclude offending values');
}
{
    local $cell->{views} = [($view) x 201];
    like($get->('iPad'), qr/abgelehnt/, 'views bounded before extraction');
}
{
    local $defs{iPad}{pages} = { map { ("page$_" => $page) } 1 .. 51 };
    like($get->('iPad'), qr/50/, 'page count bounded');
}
{
    local $data{FWEXT}{'/ipad'}{deviceName} = 'Other';
    ok(!exists(JSON::PP->new->utf8->decode($get->('iPad'))->{route}), 'conflicting route not linked');
}
{
    local $data{FWEXT}{'/ipad'};
    local $data{FWEXT}{'/ipad/'} = { deviceName => 'iPad' };
    ok(!exists(JSON::PP->new->utf8->decode($get->('iPad'))->{route}),
        'unregistered trailing-slash key does not establish a source route');
}
{
    local $view->{class} = 'irrelevant';
    local $cell->{views} = [bless({ content => '<script>secret</script>', password => 'secret' }, 'FUIP::View::Html')];
    unlike($get->('iPad'), qr/<script>|secret/, 'custom HTML and secrets not exported');
}
{
    local $page->{sysid} = 'remote';
    is(JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields}{sysid},
        'remote', 'inherited nonlocal page binding preserved as review flag');
    local $view->{sysid} = 'local';
    ok(!exists(JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields}{sysid}),
        'explicit local view overrides remote page');
}
{
    local $main::attr{iPad} = { backend_home => 'https://remote.invalid', defaultBackend => 'home' };
    is(JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields}{sysid},
        'remote', 'remote default is not mistaken for local FHEM');
    unlike($get->('iPad'), qr/remote.invalid/, 'backend URLs never exported');
}
{
    local $view->{sysid} = '<inherit>';
    ok(!exists(JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields}{sysid}),
        'default home and inherited local binding resolved without FUIP calls');
}
{
    my $large = bless { title => 'x' x 256, label => 'x' x 256, text => 'x' x 256,
        device => 'x' x 128, set => 'x' x 128 }, 'FUIP::View::Reading';
    my $largePage = bless { title => 'large', cells => [
        bless({ views => [($large) x 200] }, 'FUIP::Cell')] }, 'FUIP::Page';
    local $defs{iPad}{pages} = { map { ("page$_" => $largePage) } 1 .. 10 };
    like($get->('iPad'), qr/1 MiB/, 'aggregate response limit rejects large configuration early');
}
{
    my $multi = bless { device => ['Sensor', 'Lamp'], reading => ['temperature', 'state'] }, 'FUIP::View::ReadingsList';
    local $cell->{views} = [$view, $multi];
    my $result = JSON::PP->new->utf8->decode($get->('iPad'));
    my $fields = $result->{pages}[0]{cells}[0]{views}[1]{fields};
    is_deeply($fields->{complexFields}, ['device', 'reading'], 'ReadingsList arrays become explicit unsupported fields');
    ok(!exists($fields->{device}) && !exists($fields->{reading}), 'arrays never masquerade as single bindings');
    is($result->{pages}[0]{viewCount}, 2, 'other views and complete page remain importable');
    is_deeply($multi->{device}, ['Sensor', 'Lamp'], 'multi-bindings unchanged');
}
{
    local $view->{reading}{reading} = "bad\n";
    like($get->('iPad'), qr/\(reading.reading\)/, 'error identifies field without exposing contents');
}
{
    local $cell->{views} = [bless { device => [ ('Sensor') x 201] }, 'FUIP::View::ReadingsList'];
    like($get->('iPad'), qr/Mehrfachbindungen/, 'multi-bindings bounded');
}
{
    local $view->{reading} = 'state';
    local $view->{content} = 'timestamp';
    is(JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields}{content},
        'timestamp', 'content marker exported for scalar bindings too');
}
{
    local $cell->{views} = [bless { html => "<p>{{Sensor:temperature}}</p>\n<script>notExecuted()</script>" }, 'FUIP::View::Html'];
    my $fields = JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields};
    like($fields->{html}, qr/\{\{Sensor:temperature\}\}/, 'bounded HTML source preserved for explicit translation');
    local $cell->{views}[0]{html} = 'x' x 50001;
    like($get->('iPad'), qr/HTML/, 'oversized HTML rejected explicitly');
}
{
    my $templateView = bless { reading => { device => 'Original', reading => 'temperature' } }, 'FUIP::View::Reading';
    my $template = bless { variables => [{ name => 'sensor', fields => ['views-0-reading-device'] }],
        views => [$templateView] }, 'FUIP::ViewTemplate';
    my $instance = bless { viewtemplate => $template, sensor => 'Sensor' }, 'FUIP::ViewTemplInstance';
    local $cell->{views} = [$instance, $instance];
    my $page = JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0];
    is($page->{viewCount}, 2, 'only expanded leaf views counted; repeated templates permitted');
    is($page->{cells}[0]{views}[0]{fields}{reading}{device}, 'Sensor', 'explicit template variable substituted structurally');
    is($templateView->{reading}{device}, 'Original', 'template remains unchanged');
    local $template->{variables} = [];
    local $template->{views} = [$instance];
    like($get->('iPad'), qr/Zyklische/, 'template cycle explicitly rejected without rendering or eval');
}
{
    local $defs{BatterySensor} = { READINGS => { batteryPercent => { VAL => 75 }, Activity => { VAL => 'alive' } } };
    local $defs{IgnoredSensor} = { READINGS => { battery => { VAL => 'ok' } } };
    local $main::attr{IgnoredSensor} = { ignore => 1 };
    local $cell->{views} = [bless { exclude => [] }, 'FUIP::View::Batteries'];
    my $rows = JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields}{rows};
    is_deeply($rows, [{ device => 'BatterySensor', reading => 'batteryPercent' },
        { device => 'BatterySensor', reading => 'Activity' }], 'battery table derives existing local readings and respects ignore');
    unlike($get->('iPad'), qr/"VAL"|"alive"/, 'battery reading values not exported');
    local $cell->{views}[0]{exclude} = ['BatterySensor'];
    is_deeply(JSON::PP->new->utf8->decode($get->('iPad'))->{pages}[0]{cells}[0]{views}[0]{fields}{rows},
        [], 'explicit battery exclusions preserved');
    local $cell->{views}[0]{exclude} = ["invalid\n"];
    like($get->('iPad'), qr/Batterieausschluss/, 'invalid exclusions not silently ignored');
}
done_testing();
