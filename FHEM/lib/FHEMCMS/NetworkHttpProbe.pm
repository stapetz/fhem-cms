package FHEMCMS::NetworkHttpProbe;

use strict;
use warnings;
use IO::Socket::INET;
use File::Basename qw(dirname);
use JSON::PP qw(decode_json);

my $HAS_SSL = eval { require IO::Socket::SSL; 1 } ? 1 : 0;
my $SIGNATURES_CACHE;

sub probe_http_services {
    my ($ip, $ports_ref, $timeout) = @_;
    return [] unless $ip && $ip =~ /^\d{1,3}(?:\.\d{1,3}){3}$/;

    $timeout //= 1.5;
    my @ports = ($ports_ref && ref($ports_ref) eq 'ARRAY')
        ? @$ports_ref
        : (80, 443, 3000, 5000, 5001, 8006, 8080, 8081, 8083, 8123, 8443, 9000);

    my $signatures = _load_signatures();
    my @found;

    for my $port (@ports) {
        next unless defined $port && $port =~ /^\d+$/ && $port >= 1 && $port <= 65535;
        my $svc = _probe_single_port($ip, int($port), '/', $timeout, $signatures);
        push @found, $svc if $svc;
    }

    return \@found;
}

sub probe_single_url {
    my ($url, $timeout) = @_;
    return undef unless defined $url && $url =~ m{^(https?)://(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?(/.*)?$}i;

    my $scheme = lc($1);
    my $ip     = $2;
    my $port   = $3 ? int($3) : ($scheme eq 'https' ? 443 : 80);
    my $path   = $4 || '/';
    $timeout //= 1.5;

    my $signatures = _load_signatures();
    return _probe_single_port($ip, $port, $path, $timeout, $signatures, $scheme eq 'https' ? 1 : 0);
}

sub _load_signatures {
    return $SIGNATURES_CACHE if $SIGNATURES_CACHE;

    my $dir  = dirname(__FILE__);
    my $file = "$dir/service_signatures.json";

    if (-r $file && open(my $fh, '<:encoding(UTF-8)', $file)) {
        local $/;
        my $json_text = <$fh>;
        close($fh);
        my $parsed = eval { decode_json($json_text) };
        if ($parsed && ref($parsed) eq 'ARRAY') {
            $SIGNATURES_CACHE = $parsed;
            return $SIGNATURES_CACHE;
        }
    }

    $SIGNATURES_CACHE = [
        { appType => 'omv',           name => 'OpenMediaVault', role => 'nas',     titleRegex => 'openmediavault' },
        { appType => 'wordpress',     name => 'WordPress',      role => 'server',  bodyRegex  => 'wp-content|wp-includes|generator" content="wordpress' },
        { appType => 'shelly',        name => 'Shelly',         role => 'iot',     titleRegex => 'shelly', bodyRegex => 'shelly' },
        { appType => 'tasmota',       name => 'Tasmota',        role => 'iot',     titleRegex => 'tasmota' },
        { appType => 'homeassistant', name => 'Home Assistant', role => 'server',  titleRegex => 'home assistant', ports => [8123] },
        { appType => 'proxmox',       name => 'Proxmox VE',     role => 'server',  titleRegex => 'proxmox', ports => [8006] },
        { appType => 'pihole',        name => 'Pi-hole',        role => 'server',  titleRegex => 'pi-hole|pihole' },
        { appType => 'grafana',       name => 'Grafana',        role => 'server',  titleRegex => 'grafana', ports => [3000] },
        { appType => 'nodered',       name => 'Node-RED',       role => 'server',  titleRegex => 'node-red', ports => [1880] },
        { appType => 'fritzbox',      name => 'FRITZ!Box',      role => 'gateway', titleRegex => 'fritz!box|fritzbox' },
    ];
    return $SIGNATURES_CACHE;
}

sub _probe_single_port {
    my ($ip, $port, $start_path, $timeout, $signatures, $force_ssl) = @_;
    $start_path ||= '/';

    my $use_ssl = defined $force_ssl
        ? $force_ssl
        : (($port == 443 || $port == 5001 || $port == 8006 || $port == 8443) ? 1 : 0);
    my $scheme = $use_ssl ? 'https' : 'http';

    my ($status, $headers, $body, $final_path) = _http_get($ip, $port, $start_path, $use_ssl, $timeout);

    if (!defined $status && $use_ssl && !defined $force_ssl) {
        $use_ssl = 0;
        $scheme  = 'http';
        ($status, $headers, $body, $final_path) = _http_get($ip, $port, $start_path, 0, $timeout);
    }

    return undef unless defined $status;

    if (($status == 301 || $status == 302 || $status == 307 || $status == 308) && $headers->{'location'}) {
        my $loc = $headers->{'location'};
        my $next_path;
        if ($loc =~ m{^/}) {
            $next_path = $loc;
        } elsif ($loc =~ m{^https?://\Q$ip\E(?::\d+)?(/.*)$}i) {
            $next_path = $1;
        }
        if ($next_path) {
            my ($r_status, $r_headers, $r_body, $r_path) = _http_get($ip, $port, $next_path, $use_ssl, $timeout);
            if (defined $r_status) {
                $status     = $r_status;
                $headers    = $r_headers;
                $body       = $r_body;
                $final_path = $r_path;
            }
        }
    }

    my $server_hdr  = $headers->{'server'} // '';
    my $raw_title   = _extract_title($body);
    my $clean_title = _clean_title($raw_title);
    my $embeddable  = _is_embeddable($headers);
    my $base_url    = "$scheme://$ip:$port";
    my $favicon_url = _extract_favicon_url($body, $base_url);

    my ($app_type, $matched_name, $suggested_role) = _match_signatures(
        $clean_title || $raw_title,
        $server_hdr,
        $body,
        $port,
        $signatures
    );

    my $display_name = $matched_name || $clean_title || uc($scheme) . " ($port)";
    my $full_url     = ($start_path ne '/') ? "$base_url$start_path" : $base_url;

    return {
        id             => "tcp_$port",
        port           => $port,
        protocol       => $scheme,
        httpStatus     => $status,
        name           => $display_name,
        rawTitle       => $raw_title,
        appType        => $app_type,
        serverSoftware => _detect_webserver($server_hdr),
        url            => $full_url,
        detectedPath   => $final_path // '/',
        customUrl      => '',
        hasWebUi       => 1,
        embeddable     => $embeddable ? \1 : \0,
        openMode       => 'default',
        suggestedRole  => $suggested_role,
        faviconUrl     => $favicon_url,
    };
}

sub _http_get {
    my ($ip, $port, $path, $use_ssl, $timeout) = @_;
    $path = '/' unless defined $path && $path =~ m{^/};

    my $sock;
    if ($use_ssl) {
        return (undef, undef, undef, undef) unless $HAS_SSL;
        $sock = IO::Socket::SSL->new(
            PeerAddr        => $ip,
            PeerPort        => $port,
            Proto           => 'tcp',
            Timeout         => $timeout,
            SSL_verify_mode => 0,
        );
    } else {
        $sock = IO::Socket::INET->new(
            PeerAddr => $ip,
            PeerPort => $port,
            Proto    => 'tcp',
            Timeout  => $timeout,
        );
    }
    return (undef, undef, undef, undef) unless $sock;

    $sock->timeout($timeout) if $sock->can('timeout');
    my $req = "GET $path HTTP/1.0\r\n"
            . "Host: $ip:$port\r\n"
            . "User-Agent: FHEM-CMS/1.0\r\n"
            . "Accept: text/html,application/xhtml+xml,*/*\r\n"
            . "Connection: close\r\n\r\n";

    print {$sock} $req;

    my $raw = '';
    my $buf = '';
    while (length($raw) < 49152) {
        my $n = sysread($sock, $buf, 4096);
        last unless defined $n && $n > 0;
        $raw .= $buf;
    }
    close($sock);

    return (undef, undef, undef, undef) unless $raw =~ /^HTTP\/\d(?:\.\d)?\s+(\d{3})/i;
    my $status = int($1);

    my ($header_block, $body) = split(/\r?\n\r?\n/, $raw, 2);
    $header_block //= '';
    $body         //= '';

    my %headers;
    for my $line (split(/\r?\n/, $header_block)) {
        if ($line =~ /^([A-Za-z0-9\-]+)\s*:\s*(.*)$/) {
            my ($k, $v) = (lc($1), $2);
            $v =~ s/\s+$//;
            $headers{$k} = $v;
        }
    }

    return ($status, \%headers, $body, $path);
}

sub _extract_title {
    my ($body) = @_;
    return '' unless defined $body && $body ne '';
    if ($body =~ /<title[^>]*>(.*?)<\/title>/is) {
        my $t = $1;
        $t =~ s/<[^>]+>//g;
        $t =~ s/&amp;/&/gi;
        $t =~ s/&quot;/"/gi;
        $t =~ s/&#0?39;/'/gi;
        $t =~ s/&lt;/</gi;
        $t =~ s/&gt;/>/gi;
        $t =~ s/\s+/ /g;
        $t =~ s/^\s+|\s+$//g;
        return substr($t, 0, 140);
    }
    return '';
}

sub _clean_title {
    my ($title) = @_;
    return '' unless defined $title && $title ne '';
    my $clean = $title;
    $clean =~ s/\s*(?:\||::|-|–|—)\s*(?:Login|Sign In|Anmelden|Dashboard|Web Interface|Home)\s*$//i;
    return $clean;
}

sub _extract_favicon_url {
    my ($body, $base_url) = @_;
    return "$base_url/favicon.ico" unless defined $body && $body ne '';

    if ($body =~ /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/is
     || $body =~ /<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*icon[^"']*["']/is) {
        my $href = $1;
        return $href if $href =~ m{^https?://}i;
        return "$base_url$href" if $href =~ m{^/};
        return "$base_url/$href";
    }
    return "$base_url/favicon.ico";
}

sub _detect_webserver {
    my ($hdr) = @_;
    return '' unless defined $hdr && $hdr ne '';
    return 'nginx'         if $hdr =~ /nginx/i;
    return 'Apache'        if $hdr =~ /apache/i;
    return 'Caddy'         if $hdr =~ /caddy/i;
    return 'lighttpd'      if $hdr =~ /lighttpd/i;
    return 'Microsoft IIS' if $hdr =~ /microsoft-iis/i;
    return 'Python/ASGI'   if $hdr =~ /werkzeug|gunicorn|uvicorn|aiohttp|tornado/i;
    return substr($hdr, 0, 40);
}

sub _is_embeddable {
    my ($h) = @_;
    my $xfo = lc($h->{'x-frame-options'} // '');
    return 0 if $xfo eq 'deny' || $xfo =~ /^sameorigin/;

    my $csp = lc($h->{'content-security-policy'} // '');
    if ($csp =~ /frame-ancestors\s+([^;]+)/) {
        my $ancestors = $1;
        return 0 if $ancestors =~ /'none'/ || $ancestors =~ /'self'/;
    }
    return 1;
}

sub _match_signatures {
    my ($title, $server, $body, $port, $signatures) = @_;
    my $t = lc($title  // '');
    my $s = lc($server // '');
    my $b = lc(substr($body // '', 0, 20000));

    for my $sig (@$signatures) {
        my $matched = 0;

        if ($sig->{titleRegex} && $t ne '') {
            my $re = $sig->{titleRegex};
            $matched = 1 if eval { $t =~ /$re/i };
        }
        if (!$matched && $sig->{bodyRegex} && $b ne '') {
            my $re = $sig->{bodyRegex};
            $matched = 1 if eval { $b =~ /$re/i };
        }
        if (!$matched && $sig->{serverRegex} && $s ne '') {
            my $re = $sig->{serverRegex};
            $matched = 1 if eval { $s =~ /$re/i };
        }
        if (!$matched && $sig->{ports} && ref($sig->{ports}) eq 'ARRAY') {
            for my $p (@{$sig->{ports}}) {
                if (int($p) == $port) {
                    $matched = 1;
                    last;
                }
            }
        }

        if ($matched) {
            my $name = ($sig->{usePageTitle} && $title) ? $title : ($sig->{name} || $title);
            return ($sig->{appType} || 'web', $name, $sig->{role} || '');
        }
    }

    return ('web', '', '');
}

1;



