package FHEMCMS::SatPsi;

use strict;
use warnings;
use Encode qw(decode FB_CROAK);
use Unicode::Normalize qw(NFC);
use JSON::PP ();

sub crc32 {
    my ($bytes) = @_;
    my $crc = 0xffffffff;
    for my $byte (unpack('C*', $bytes)) {
        $crc ^= $byte << 24;
        for (1 .. 8) {
            $crc = (($crc << 1) ^ (($crc & 0x80000000) ? 0x04c11db7 : 0)) & 0xffffffff;
        }
    }
    return $crc;
}

sub packets {
    my ($state, $packet) = @_;
    return (undef, 'Ungueltiger MPEG-TS-Zustand') if (ref($state) ne 'HASH');
    return (undef, 'Ungueltiges MPEG-TS-Paket')
        if (!defined($packet) || ref($packet) || length($packet) != 188 || ord(substr($packet, 0, 1)) != 0x47);
    my ($flags, $low, $control) = unpack('CCC', substr($packet, 1, 3));
    my $pid = (($flags & 0x1f) << 8) | $low;
    return (undef, 'Fehlerhaftes oder verschluesseltes MPEG-TS-Paket')
        if (($flags & 0x80) || ($control & 0xc0) || !($control & 0x30));
    return ([], undef) if ($pid == 0x1fff || !($control & 0x10));
    my $payload = substr($packet, 4);
    if ($control & 0x20) {
        my $length = ord(substr($payload, 0, 1));
        return (undef, 'Ungueltiges MPEG-TS-Adaptionsfeld') if ($length > 183 || length($payload) < $length + 1);
        substr($payload, 0, $length + 1, '');
    }
    return ([], undef) if (!length($payload));
    return (undef, 'Zu viele MPEG-TS-PIDs') if (!exists($state->{$pid}) && keys(%{$state}) >= 128);
    my $current = $state->{$pid} //= {buffer => ''};
    my $counter = $control & 15;
    if (defined($current->{counter})) {
        return ([], undef) if ($counter == $current->{counter} && $packet eq ($current->{lastPacket} // ''));
        if ($counter != (($current->{counter} + 1) & 15)) {
            delete($state->{$pid});
            return (undef, 'MPEG-TS-Paketverlust');
        }
    }
    $current->{counter} = $counter;
    $current->{lastPacket} = $packet;
    my @sections;
    if ($flags & 0x40) {
        my $pointer = ord(substr($payload, 0, 1, ''));
        return (undef, 'Ungueltiger MPEG-TS-Pointer') if ($pointer > length($payload));
        my $tail = substr($payload, 0, $pointer, '');
        if (length($current->{buffer})) {
            $current->{buffer} .= $tail;
            my ($complete, $error) = _extract($current->{buffer});
            return (undef, $error) if (defined($error));
            return (undef, 'Unvollstaendige MPEG-TS-Sektion') if (length($current->{buffer}));
            push(@sections, @{$complete});
        }
    } elsif (!length($current->{buffer})) {
        return ([], undef);
    }
    $current->{buffer} .= $payload;
    my ($complete, $error) = _extract($current->{buffer});
    return (undef, $error) if (defined($error));
    push(@sections, @{$complete});
    return (\@sections, undef);
}

sub _extract {
    my ($buffer) = \$_[0];
    my @complete;
    while (length($$buffer)) {
        if (ord(substr($$buffer, 0, 1)) == 0xff) {
            return (undef, 'Ungueltige MPEG-TS-Fuellbytes') if ($$buffer =~ /[^\xff]/);
            $$buffer = '';
            last;
        }
        last if (length($$buffer) < 3);
        my $size = ((ord(substr($$buffer, 1, 1)) & 15) << 8) | ord(substr($$buffer, 2, 1));
        my $table = ord(substr($$buffer, 0, 1));
        my $limit = $table >= 0x4e && $table <= 0x6f ? 4093 : 1021;
        return (undef, 'Ungueltige MPEG-TS-Sektionslaenge') if ($size < 9 || $size > $limit);
        last if (length($$buffer) < $size + 3);
        push(@complete, substr($$buffer, 0, $size + 3, ''));
    }
    return (\@complete, undef);
}

sub section {
    my ($bytes) = @_;
    return (undef, 'Ungueltige PSI-Sektion') if (!defined($bytes) || ref($bytes) || length($bytes) < 12);
    my @header = unpack('C3', substr($bytes, 0, 3));
    my $size = (($header[1] & 15) << 8) | $header[2];
    my $limit = $header[0] >= 0x4e && $header[0] <= 0x6f ? 4093 : 1021;
    return (undef, 'Ungueltige PSI-Sektionslaenge')
        if (!($header[1] & 0x80) || $size < 9 || $size > $limit || length($bytes) != $size + 3);
    return (undef, 'Ungueltige PSI-Pruefsumme') if (crc32($bytes) != 0);
    return (undef, 'PSI-Sektion ist nicht aktuell') if (!(ord(substr($bytes, 5, 1)) & 1));
    return ({table => $header[0], extension => unpack('n', substr($bytes, 3, 2)),
        version => (ord(substr($bytes, 5, 1)) >> 1) & 31,
        number => ord(substr($bytes, 6, 1)), last => ord(substr($bytes, 7, 1)),
        body => substr($bytes, 8, length($bytes) - 12)}, undef);
}

sub descriptors {
    my ($bytes) = @_;
    my @result;
    while (length($bytes)) {
        return (undef, 'Unvollstaendiger DVB-Deskriptor') if (length($bytes) < 2);
        my ($tag, $length) = unpack('CC', substr($bytes, 0, 2, ''));
        return (undef, 'Ungueltige DVB-Deskriptorlaenge') if (length($bytes) < $length);
        push(@result, [$tag, substr($bytes, 0, $length, '')]);
    }
    return (\@result, undef);
}

sub name {
    my ($bytes) = @_;
    return undef if (!defined($bytes) || $bytes eq '');
    my ($text, $error) = epg_text($bytes);
    return undef if (defined($error) || !defined($text));
    $text =~ s/\A\s+|\s+\z//g;
    return undef if ($text !~ /\S/ || length($text) > 256 || $text =~ /[\x00-\x1f\x7f]/);
    return $text;
}

sub epg_text {
    my ($bytes) = @_;
    return ('', undef) if ($bytes eq '');
    my $selector = ord(substr($bytes, 0, 1));
    my $encoding = 'ASCII';
    if ($selector == 0x15) {
        substr($bytes, 0, 1, '');
        $encoding = 'UTF-8';
    } elsif ($selector >= 1 && $selector <= 11 && $selector != 8) {
        substr($bytes, 0, 1, '');
        $encoding = 'iso-8859-' . ($selector + 4);
    } elsif ($selector == 0x10 && length($bytes) >= 3 && ord(substr($bytes, 1, 1)) == 0) {
        my $part = ord(substr($bytes, 2, 1));
        return (undef, 'Nicht unterstuetzte EPG-Textkodierung') if ($part < 1 || $part > 15 || $part == 12);
        substr($bytes, 0, 3, '');
        $encoding = "iso-8859-$part";
    } elsif ($selector < 0x20) {
        return (undef, 'Nicht unterstuetzte EPG-Textkodierung');
    } else {
        my %accents = (0xc1 => 0x300, 0xc2 => 0x301, 0xc3 => 0x302, 0xc4 => 0x303,
            0xc5 => 0x304, 0xc6 => 0x306, 0xc7 => 0x307, 0xc8 => 0x308,
            0xca => 0x30a, 0xcb => 0x327, 0xcd => 0x30b, 0xce => 0x328, 0xcf => 0x30c);
        my $text = '';
        while (length($bytes)) {
            my $byte = ord(substr($bytes, 0, 1, ''));
            next if ($byte == 0x86 || $byte == 0x87);
            if ($byte == 0x8a) { $text .= ' '; next; }
            if (exists($accents{$byte})) {
                return (undef, 'Ungueltige ISO-6937-Akzentfolge') if (!length($bytes));
                my $base = substr($bytes, 0, 1, '');
                return (undef, 'Ungueltige ISO-6937-Akzentfolge') if ($base !~ /\A[A-Za-z]\z/);
                $text .= NFC($base . chr($accents{$byte}));
            } elsif ($byte >= 0x20 && $byte <= 0x7e) {
                $text .= chr($byte);
            } elsif ($byte == 0xfb) {
                $text .= chr(0xdf);
            } elsif ($byte == 0xa0) {
                $text .= ' ';
            } else {
                return (undef, 'Nicht unterstuetztes ISO-6937-Zeichen im EPG');
            }
        }
        return ($text, undef);
    }
    $bytes =~ s/[\x86\x87]//g if ($encoding ne 'UTF-8');
    $bytes =~ s/\x8a/ /g if ($encoding ne 'UTF-8');
    my $text = eval { decode($encoding, $bytes, FB_CROAK) };
    return (undef, 'Ungueltiger EPG-Text') if ($@ || !defined($text) || $text =~ /[\x00-\x1f\x7f-\x9f]/);
    return ($text, undef);
}

sub eit {
    my ($bytes, $service) = @_;
    my ($section, $error) = section($bytes);
    return (undef, $error) if (defined($error));
    return (undef, 'Keine aktuelle EIT-Sektion') if ($section->{table} != 0x4e);
    return (undef, undef) if ($section->{extension} != $service);
    return (undef, 'Ungueltige EIT-Sektion') if (length($section->{body}) < 6
        || $section->{number} > 1 || $section->{last} > 1 || $section->{number} > $section->{last});
    my $body = substr($section->{body}, 6);
    my @events;
    while (length($body)) {
        return (undef, 'Unvollstaendiges EPG-Ereignis') if (length($body) < 12 || @events >= 2);
        my ($id, $mjd, @time) = unpack('nnC6n', substr($body, 0, 12, ''));
        my $flags = pop(@time);
        my @decimal;
        for my $byte (@time) {
            return (undef, 'Ungueltige EPG-Zeit') if (($byte >> 4) > 9 || ($byte & 15) > 9);
            push(@decimal, ($byte >> 4) * 10 + ($byte & 15));
        }
        return (undef, 'Ungueltige EPG-Zeit') if ($decimal[0] > 23 || $decimal[1] > 59
            || $decimal[2] > 59 || $decimal[4] > 59 || $decimal[5] > 59);
        my $length = $flags & 0xfff;
        return (undef, 'Ungueltige EPG-Deskriptorlaenge') if (length($body) < $length);
        my ($descriptors, $descError) = descriptors(substr($body, 0, $length, ''));
        return (undef, $descError) if (defined($descError));
        my ($title, $description, $language) = ('', '', '');
        my %extended;
        for my $descriptor (@{$descriptors}) {
            if ($descriptor->[0] == 0x4e) {
                my $data = $descriptor->[1];
                return (undef, 'Ungueltiger erweiterter EPG-Deskriptor') if (length($data) < 6);
                my $sequence = ord(substr($data, 0, 1, ''));
                my ($number, $last) = ($sequence >> 4, $sequence & 15);
                my $lang = substr($data, 0, 3, '');
                return (undef, 'Ungueltiger erweiterter EPG-Deskriptor')
                    if ($lang !~ /\A[a-z]{3}\z/ || $number > $last);
                my $itemsLength = ord(substr($data, 0, 1, ''));
                return (undef, 'Ungueltige erweiterte EPG-Eintraege') if (length($data) < $itemsLength + 1);
                my $items = substr($data, 0, $itemsLength, '');
                my @parts;
                while (length($items)) {
                    my $labelLength = ord(substr($items, 0, 1, ''));
                    return (undef, 'Ungueltiger erweiterter EPG-Eintrag') if (length($items) < $labelLength + 1);
                    my ($label, $labelError) = epg_text(substr($items, 0, $labelLength, ''));
                    return (undef, $labelError) if (defined($labelError));
                    my $valueLength = ord(substr($items, 0, 1, ''));
                    return (undef, 'Ungueltiger erweiterter EPG-Eintrag') if (length($items) < $valueLength);
                    my ($value, $valueError) = epg_text(substr($items, 0, $valueLength, ''));
                    return (undef, $valueError) if (defined($valueError));
                    push(@parts, join(': ', grep { length($_) } ($label, $value)));
                }
                my $textLength = ord(substr($data, 0, 1, ''));
                return (undef, 'Ungueltiger erweiterter EPG-Text') if (length($data) != $textLength);
                my ($text, $textError) = epg_text($data);
                return (undef, $textError) if (defined($textError));
                push(@parts, $text) if (length($text));
                return (undef, 'Widerspruechlicher erweiterter EPG-Deskriptor')
                    if (exists($extended{$lang}{last}) && $extended{$lang}{last} != $last
                        || exists($extended{$lang}{parts}{$number}));
                $extended{$lang}{last} = $last;
                $extended{$lang}{parts}{$number} = join(' ', @parts);
                next;
            }
            next if ($descriptor->[0] != 0x4d);
            my $data = $descriptor->[1];
            return (undef, 'Ungueltiger EPG-Sendungsdeskriptor') if (length($data) < 5);
            my $lang = substr($data, 0, 3, '');
            return (undef, 'Ungueltige EPG-Sprache') if ($lang !~ /\A[a-z]{3}\z/);
            my $titleLength = ord(substr($data, 0, 1, ''));
            return (undef, 'Ungueltiger EPG-Titel') if (length($data) < $titleLength + 1);
            my ($eventTitle, $textError) = epg_text(substr($data, 0, $titleLength, ''));
            return (undef, $textError) if (defined($textError));
            my $textLength = ord(substr($data, 0, 1, ''));
            return (undef, 'Ungueltige EPG-Beschreibung') if (length($data) != $textLength);
            my ($eventText, $descriptionError) = epg_text($data);
            return (undef, $descriptionError) if (defined($descriptionError));
            if (!$language || $lang eq 'deu') {
                ($title, $description, $language) = ($eventTitle, $eventText, $lang);
            }
        }
        my $extra = $extended{$language};
        my $extendedDescription = '';
        if ($extra) {
            return (undef, 'Unvollstaendige erweiterte EPG-Beschreibung')
                if (grep { !exists($extra->{parts}{$_}) } 0 .. $extra->{last});
            $extendedDescription = join('', map { $extra->{parts}{$_} } 0 .. $extra->{last});
        }
        push(@events, {id => $id, start => ($mjd - 40587) * 86400
            + $decimal[0] * 3600 + $decimal[1] * 60 + $decimal[2],
            duration => $decimal[3] * 3600 + $decimal[4] * 60 + $decimal[5],
            title => $title, description => $description, language => $language,
            (length($extendedDescription) ? (extendedDescription => $extendedDescription) : ())});
    }
    return ({version => $section->{version}, number => $section->{number}, events => \@events}, undef);
}

sub pat {
    my ($bytes) = @_;
    my ($section, $error) = section($bytes);
    return (undef, $error) if (defined($error));
    return (undef, 'Keine PAT-Sektion') if ($section->{table} != 0 || length($section->{body}) % 4);
    my %programs;
    while (length($section->{body})) {
        my ($service, $pid) = unpack('nn', substr($section->{body}, 0, 4, ''));
        next if (!$service);
        $pid &= 0x1fff;
        return (undef, 'Ungueltige PAT-PID') if (!$pid || $pid == 0x1fff || exists($programs{$service}));
        $programs{$service} = $pid;
    }
    return ({transportId => $section->{extension}, version => $section->{version}, number => $section->{number},
        last => $section->{last}, programs => \%programs}, undef);
}

sub pmt {
    my ($bytes) = @_;
    my ($section, $error) = section($bytes);
    return (undef, $error) if (defined($error));
    my $body = $section->{body};
    return (undef, 'Keine gueltige PMT-Sektion') if ($section->{table} != 2 || length($body) < 4);
    my $programLength = unpack('n', substr($body, 2, 2)) & 0x0fff;
    return (undef, 'Ungueltige PMT-Deskriptoren') if (length($body) < 4 + $programLength);
    my ($programDescriptors, $descriptorError) = descriptors(substr($body, 4, $programLength));
    return (undef, $descriptorError) if (defined($descriptorError));
    my $scrambled = scalar grep { $_->[0] == 9 } @{$programDescriptors};
    substr($body, 0, 4 + $programLength, '');
    my (@video, @audio);
    while (length($body)) {
        return (undef, 'Unvollstaendiger PMT-Stream') if (length($body) < 5);
        my ($type, $pid, $size) = unpack('Cnn', substr($body, 0, 5, ''));
        $pid &= 0x1fff;
        $size &= 0x0fff;
        return (undef, 'Ungueltige PMT-Streamlaenge') if (length($body) < $size);
        my ($streamDescriptors, $streamError) = descriptors(substr($body, 0, $size, ''));
        return (undef, $streamError) if (defined($streamError));
        $scrambled ||= scalar grep { $_->[0] == 9 } @{$streamDescriptors};
        return (undef, 'Ungueltige PMT-Stream-PID') if (!$pid || $pid == 0x1fff);
        push(@video, $pid) if ($type == 1 || $type == 2 || $type == 0x1b || $type == 0x24);
        push(@audio, $pid) if ($type == 3 || $type == 4 || $type == 0x0f || $type == 0x11
            || ($type == 6 && grep { $_->[0] == 0x6a || $_->[0] == 0x7a } @{$streamDescriptors}));
    }
    return (undef, 'Mehrteilige PMT wird nicht unterstuetzt') if ($section->{number} || $section->{last});
    return ({serviceId => $section->{extension}, video => \@video, audio => \@audio,
        scrambled => $scrambled ? 1 : 0}, undef);
}

sub service_class {
    my ($type) = @_;
    return {kind => 'tv', quality => 'sd'} if ($type == 1 || $type == 0x16);
    return {kind => 'tv', quality => 'hd'} if ($type == 0x19);
    return {kind => 'tv', quality => 'uhd'} if ($type == 0x1f);
    return {kind => 'radio', quality => 'audio'} if ($type == 2 || $type == 0x0a);
    return {kind => 'data'} if ($type == 0x0c);
    return undef;
}

sub metadata_error {
    my ($channel) = @_;
    return 'Ungueltige Senderklassifizierung' if (exists($channel->{type})
        && (!defined($channel->{type}) || ref($channel->{type}) || $channel->{type} ne $channel->{kind})
        || exists($channel->{encrypted}) && !JSON::PP::is_bool($channel->{encrypted})
        || exists($channel->{quality}) && (!defined($channel->{quality}) || ref($channel->{quality})
            || ($channel->{kind} eq 'tv' ? $channel->{quality} !~ /\A(?:sd|hd|uhd)\z/
                : $channel->{kind} eq 'radio' ? $channel->{quality} ne 'audio' : 1)));
    return undef;
}

sub sdt {
    my ($bytes) = @_;
    my ($section, $error) = section($bytes);
    return (undef, $error) if (defined($error));
    my $body = $section->{body};
    return (undef, 'Keine gueltige SDT-Sektion') if ($section->{table} != 0x42 || length($body) < 3);
    my $network = unpack('n', substr($body, 0, 2));
    substr($body, 0, 3, '');
    my %services;
    while (length($body)) {
        return (undef, 'Unvollstaendiger SDT-Eintrag') if (length($body) < 5);
        my ($id, undef, $flags) = unpack('nCn', substr($body, 0, 5, ''));
        my $length = $flags & 0x0fff;
        return (undef, 'Ungueltige SDT-Deskriptorlaenge') if (length($body) < $length);
        my ($list, $listError) = descriptors(substr($body, 0, $length, ''));
        return (undef, $listError) if (defined($listError));
        return (undef, 'Doppelter SDT-Sender') if exists($services{$id});
        for my $descriptor (@{$list}) {
            next if ($descriptor->[0] != 0x48);
            my $data = $descriptor->[1];
            return (undef, 'Ungueltiger Service-Deskriptor') if (length($data) < 3);
            my ($type, $providerLength) = unpack('CC', substr($data, 0, 2));
            return (undef, 'Ungueltiger Service-Provider') if (length($data) < 3 + $providerLength);
            my $nameLength = ord(substr($data, 2 + $providerLength, 1));
            return (undef, 'Ungueltiger Service-Name') if (length($data) != 3 + $providerLength + $nameLength);
            return (undef, 'Doppelter Service-Deskriptor') if exists($services{$id});
            my $class = service_class($type);
            my $name = name(substr($data, 3 + $providerLength, $nameLength));
            next if (!$class || !defined($name));
            $services{$id} = {type => $type, %{$class}, name => $name,
                scrambled => ($flags & 0x1000) ? 1 : 0,
                encrypted => (($flags & 0x1000) >> 12) ? JSON::PP::true : JSON::PP::false};
        }
    }
    return ({transportId => $section->{extension}, networkId => $network, version => $section->{version},
        number => $section->{number}, last => $section->{last}, services => \%services}, undef);
}

sub satellite_tuning {
    my ($descriptor) = @_;
    return (undef, 'Ungueltiger Satellitendeskriptor')
        if (!defined($descriptor) || ref($descriptor) || length($descriptor) != 11);
    my $frequency = unpack('H8', substr($descriptor, 0, 4));
    my $position = unpack('H4', substr($descriptor, 4, 2));
    my $symbols = substr(unpack('H8', substr($descriptor, 7, 4)), 0, 7);
    return (undef, 'Ungueltige Satelliten-BCD-Daten')
        if ($frequency !~ /\A[0-9]{8}\z/ || $position !~ /\A[0-9]{4}\z/
            || $symbols !~ /\A[0-9]{7}\z/);
    my $flags = ord(substr($descriptor, 6, 1));
    my @polarisations = qw(h v l r);
    my @modulations = ('auto', 'qpsk', '8psk', '16qam');
    my @fec = ('', '12', '23', '34', '56', '78', '89', '', '', '910');
    my $fec = $fec[ord(substr($descriptor, 10, 1)) & 15] // '';
    my $freq = $frequency / 100;
    my $sr = $symbols / 10;
    return (undef, 'Satellitentransponder ausserhalb des Suchbereichs')
        if ($freq < 10000 || $freq > 12999 || $sr < 1000 || $sr > 99999 || $sr != int($sr));
    return ({freq => 0 + $freq, sr => 0 + $sr, pol => $polarisations[($flags >> 5) & 3],
        msys => ($flags & 4) ? 'dvbs2' : 'dvbs', mtype => $modulations[$flags & 3], position => 0 + $position,
        east => ($flags & 0x80) ? 1 : 0, ($fec ne '' ? (fec => $fec) : ())}, undef);
}

sub nit {
    my ($bytes) = @_;
    my ($section, $error) = section($bytes);
    return (undef, $error) if (defined($error));
    my $body = $section->{body};
    return (undef, 'Keine gueltige NIT-Sektion') if (($section->{table} != 0x40 && $section->{table} != 0x41) || length($body) < 4);
    my $networkLength = unpack('n', substr($body, 0, 2)) & 0x0fff;
    return (undef, 'Ungueltige NIT-Netzwerkdeskriptoren') if (length($body) < $networkLength + 4);
    my (undef, $networkError) = descriptors(substr($body, 2, $networkLength));
    return (undef, $networkError) if (defined($networkError));
    substr($body, 0, 2 + $networkLength, '');
    my $loopLength = unpack('n', substr($body, 0, 2, '')) & 0x0fff;
    return (undef, 'Ungueltige NIT-Transportlaenge') if (length($body) != $loopLength);
    my (@transports, @transponders);
    while (length($body)) {
        return (undef, 'Unvollstaendiger NIT-Transport') if (length($body) < 6);
        my ($transport, $network, $size) = unpack('nnn', substr($body, 0, 6, ''));
        $size &= 0x0fff;
        return (undef, 'Ungueltige NIT-Deskriptorlaenge') if (length($body) < $size);
        my ($list, $listError) = descriptors(substr($body, 0, $size, ''));
        return (undef, $listError) if (defined($listError));
        for my $descriptor (@{$list}) {
            next if ($descriptor->[0] != 0x43);
            return (undef, 'Ungueltiger Satellitendeskriptor') if (length($descriptor->[1]) != 11);
            my $orbital = unpack('H4', substr($descriptor->[1], 4, 2));
            return (undef, 'Ungueltige Satellitenposition') if ($orbital !~ /\A[0-9]{4}\z/);
            my $east = ord(substr($descriptor->[1], 6, 1)) & 0x80;
            push(@transports, {transportId => $transport, networkId => $network,
                orbitalTenths => 0 + $orbital, east => $east ? 1 : 0});
            my ($tuning, $tuningError) = satellite_tuning($descriptor->[1]);
            next if (defined($tuningError) && $tuningError eq 'Satellitentransponder ausserhalb des Suchbereichs');
            return (undef, $tuningError) if (defined($tuningError));
            push(@transponders, {%{$tuning}, transportId => $transport, networkId => $network});
        }
    }
    return ({networkId => $section->{extension}, version => $section->{version}, number => $section->{number},
        last => $section->{last}, transports => \@transports, transponders => \@transponders}, undef);
}

sub collect {
    my ($state, $pid, $bytes) = @_;
    return 'Ungueltiger Suchlaufzustand' if (ref($state) ne 'HASH');
    return 'Ungueltige Suchlauf-PID' if (!defined($pid) || ref($pid) || $pid !~ /\A[0-9]+\z/ || $pid > 8190);
    my ($section, $error) = section($bytes);
    return $error if (defined($error));
    my $table = $section->{table};
    my ($kind, $data);
    if ($pid == 0 && $table == 0) {
        $kind = 'pat';
        ($data, $error) = pat($bytes);
    } elsif ($pid == 17 && $table == 0x42) {
        $kind = 'sdt';
        ($data, $error) = sdt($bytes);
    } elsif ($pid == 16 && ($table == 0x40 || $table == 0x41)) {
        $kind = $table == 0x40 ? 'nit' : 'nitOther';
        ($data, $error) = nit($bytes);
    } elsif ($table == 2 && $state->{pids}{$pid}) {
        ($data, $error) = pmt($bytes);
        return $error if (defined($error));
        return 'PMT gehoert nicht zur PAT' if (!$state->{pids}{$pid}{$data->{serviceId}});
        $state->{pmts}{$data->{serviceId}} = $data;
        return undef;
    } else {
        return undef;
    }
    return $error if (defined($error));
    return 'Ungueltige Sektionsnummer' if ($data->{number} > $data->{last});
    my $container = $kind eq 'nitOther' ? ($state->{nitOther} //= {}) : $state;
    my $key = $kind eq 'nitOther' ? $section->{extension} : $kind;
    return 'Zu viele fremde NIT-Netzwerke' if ($kind eq 'nitOther' && !exists($container->{$key}) && keys(%{$container}) >= 16);
    my $current = $container->{$key};
    if (!$current || $current->{version} != $data->{version}
        || $current->{extension} != $section->{extension} || $current->{last} != $data->{last}) {
        $current = $container->{$key} = {version => $data->{version}, extension => $section->{extension},
            last => $data->{last}, sections => {}};
        if ($kind eq 'pat') {
            $state->{pids} = {};
            $state->{pmts} = {};
        }
    }
    $current->{sections}{$data->{number}} = $data;
    if ($kind eq 'pat') {
        my $oldPids = $state->{pids} || {};
        my (%pids, %unchanged);
        for my $section (values %{$current->{sections}}) {
            for my $service (keys %{$section->{programs}}) {
                my $pmtPid = $section->{programs}{$service};
                $pids{$pmtPid}{$service} = 1;
                $unchanged{$service} = 1
                    if ($oldPids->{$pmtPid} && $oldPids->{$pmtPid}{$service});
            }
        }
        for my $service (keys %{$state->{pmts} || {}}) {
            delete($state->{pmts}{$service}) if (!$unchanged{$service});
        }
        $state->{pids} = \%pids;
    }
    return undef;
}

sub transponders {
    my ($state) = @_;
    my @tables = ($state->{nit}, values %{$state->{nitOther} || {}});
    return [map { map { @{$_->{transponders}} } values %{$_->{sections}} }
        grep { $_ && scalar(keys %{$_->{sections}}) == $_->{last} + 1 } @tables];
}

sub channels {
    my ($state, $position, $includeData, $provenance, $allowInherited) = @_;
    return (undef, 'Ungueltiger Suchlaufzustand') if (ref($state) ne 'HASH');
    return (undef, 'Ungueltige Satellitenposition')
        if (!defined($position) || ref($position) || $position !~ /\A(?:192|130|282)\z/);
    for my $kind (qw(pat sdt)) {
        my $table = $state->{$kind};
        return (undef, "Unvollstaendige $kind-Tabelle")
            if (!$table || scalar(keys %{$table->{sections}}) != $table->{last} + 1);
    }
    my $transport = $state->{pat}{extension};
    return (undef, 'PAT und SDT gehoeren zu verschiedenen Transporten')
        if ($state->{sdt}{extension} != $transport);
    my (%services, %programs, %networks);
    for my $item (values %{$state->{pat}{sections}}) {
        for my $id (keys %{$item->{programs}}) {
            return (undef, 'Doppelter PAT-Sender') if exists($programs{$id});
            $programs{$id} = $item->{programs}{$id};
        }
    }
    for my $item (values %{$state->{sdt}{sections}}) {
        $networks{$item->{networkId}} = 1;
        for my $id (keys %{$item->{services}}) {
            return (undef, 'Doppelter SDT-Sender') if exists($services{$id});
            $services{$id} = $item->{services}{$id};
        }
    }
    return (undef, 'SDT enthaelt verschiedene Netzwerkkennungen') if (keys(%networks) != 1);
    my $hasProvenance = ref($provenance) eq 'HASH'
        && (exists($provenance->{expectedTransportId}) || exists($provenance->{expectedNetworkId}));
    if ($hasProvenance) {
        return (undef, 'Ungueltige NIT-Transponderkennung')
            if (!defined($provenance->{expectedTransportId}) || ref($provenance->{expectedTransportId})
                || !defined($provenance->{expectedNetworkId}) || ref($provenance->{expectedNetworkId})
                || $provenance->{expectedTransportId} !~ /\A[0-9]{1,5}\z/
                || $provenance->{expectedNetworkId} !~ /\A[0-9]{1,5}\z/
                || $provenance->{expectedTransportId} > 65535 || $provenance->{expectedNetworkId} > 65535);
        return (undef, 'PAT/SDT widersprechen NIT-Transponderkennung')
            if ($transport != $provenance->{expectedTransportId}
                || !$networks{$provenance->{expectedNetworkId}});
    }
    my $nit = $state->{nit};
    my $completeNit = $nit && scalar(keys %{$nit->{sections}}) == $nit->{last} + 1;
    my @matches = $nit ? grep { $_->{transportId} == $transport && $networks{$_->{networkId}} }
        map { @{$_->{transports}} } values %{$nit->{sections}} : ();
    return (undef, 'Satellitenposition ist nicht durch NIT bestaetigt')
        if (grep { !$_->{east} || $_->{orbitalTenths} != $position } @matches);
    my $inherited = 0;
    if ($completeNit) {
        return (undef, 'Satellitenposition ist nicht durch NIT bestaetigt') if (!@matches);
    } else {
        return (undef, 'Unvollstaendige nit-Tabelle') if (!$hasProvenance || !$allowInherited);
        $inherited = 1;
    }
    my @channels;
    for my $id (sort { $a <=> $b } keys %programs) {
        my $service = $services{$id};
        next if (!$service || !defined($service->{name}));
        my $kind = $service->{kind};
        next if ($kind eq 'data' && !$includeData);
        my $pmt = $state->{pmts}{$id};
        return (undef, "PMT fuer Service $id fehlt") if (!$pmt);
        my $encrypted = $service->{scrambled} || $pmt->{scrambled};
        next if (!$encrypted && $kind ne 'data' && (!@{$pmt->{audio}} || ($kind eq 'tv' && !@{$pmt->{video}})));
        push(@channels, {name => $service->{name}, serviceId => 0 + $id, kind => $kind,
            type => $kind, ($kind ne 'data' ? (quality => $service->{quality}) : ()),
            encrypted => $encrypted ? JSON::PP::true : JSON::PP::false,
            pmt => $programs{$id}, (@{$pmt->{audio}} ? (apid => $pmt->{audio}[0]) : ()),
            ($kind eq 'tv' && @{$pmt->{video}} ? (vpid => $pmt->{video}[0]) : ())});
    }
    return (\@channels, undef, $inherited);
}

1;
