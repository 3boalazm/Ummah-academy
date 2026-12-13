<?php
/**
 * Website forms → e-mail.
 *
 * `npm run build:hostinger` copies this file to dist/forms/notify.php. The booking wizard, the teacher
 * application and the placement test POST their JSON here, and it becomes one plain-text message to the
 * academy mailbox. info@ummahacademy.net forwards a copy to the team's Gmail (hPanel → Emails →
 * Forwarders), so the one recipient below reaches both inboxes.
 *
 * Nothing the visitor types reaches a mail header except a validated Reply-To address and an encoded,
 * single-line subject.
 *
 * Speed of reply is what converts a request into a lesson, so every real request (not the anonymous
 * placement test) carries a one-tap WhatsApp link with a greeting already written in the visitor's own
 * language, and the subject names that language. Optionally a push to Telegram too: put a file called
 * ummah-alerts.php ABOVE public_html (next to the domain's public_html folder, never inside it) that
 * returns ['telegram_token' => '…', 'telegram_chat' => '…']. Without that file nothing is sent anywhere.
 */
declare(strict_types=1);

const MAIL_TO = 'info@ummahacademy.net';
const MAIL_FROM = 'info@ummahacademy.net';
const SITE_ORIGINS = ['https://ummahacademy.net', 'https://www.ummahacademy.net'];
// optional Telegram push (see the header); kept outside the web root because it holds a bot token
const ALERTS_FILE = __DIR__ . '/../../ummah-alerts.php';
const MAX_BODY_BYTES = 20000;
// One visitor per hour, and everyone together per day: a flood must not bury the mailbox, and anonymous
// level tests must not use up the allowance of real requests.
const PER_VISITOR_HOUR = ['request' => 8, 'level-test' => 8];
const PER_DAY = ['request' => 200, 'level-test' => 60];

const KINDS = [
    'trial' => 'طلب حصة تجريبية',
    'training' => 'طلب توظيف (معلم)',
    'level-test' => 'نتيجة اختبار مستوى',
    'contact' => 'رسالة من الموقع',
];

// label => keys to look for, first at the top level of the request, then inside "payload"
const FIELDS = [
    'رقم المرجع' => ['reference'],
    'الاسم' => ['name', 'firstName'],
    'واتساب / تليفون' => ['whatsappE164', 'phone', 'whatsapp'],
    'البريد' => ['email'],
    'البلد' => ['country'],
    'المنطقة الزمنية' => ['timezone'],
    'المتعلّم' => ['learner'],
    'سن الطفل' => ['childAge'],
    'الكورس' => ['course'],
    'المستوى' => ['level'],
    'الأيام' => ['days'],
    'الوقت' => ['time'],
    'لغة التواصل المفضلة' => ['prefLang'],
    'تفضيل المعلم' => ['teacherGender'],
    'المعلم المطلوب' => ['teacher'],
    'الباقة' => ['plan'],
    'الكلية' => ['faculty'],
    'سنة التخرج' => ['graduationYear'],
    'الإجازة' => ['ijazah'],
    'الخبرة' => ['experience'],
    'التخصص' => ['specialisation'],
    'مستوى الإنجليزي' => ['english'],
    'طريقة الإرسال اللي اختارها' => ['channel'],
    'المسار' => ['trackLabel', 'track'],
    'النتيجة %' => ['percent'],
    'الترشيح' => ['recommended'],
];

/** The first message the person on duty sends, already in the visitor's language. */
function greeting(string $lang, string $name, string $reference): string
{
    $who = $name !== '' ? ' ' . $name : '';
    $ref = $reference !== '' ? ' (' . $reference . ')' : '';
    switch ($lang) {
        case 'ar':
            return 'السلام عليكم ورحمة الله وبركاته' . $who . '، معك أكاديمية الأمة. وصلنا طلب حصتك المجانية' . $ref . '. ما الأيام والأوقات المناسبة لك؟';
        case 'fr':
            return 'Assalamu alaykum' . $who . ', ici Ummah Academy. Nous avons bien reçu votre demande de séance gratuite' . $ref . '. Quels jours et quelles heures vous conviennent ?';
        case 'de':
            return 'Assalamu alaikum' . $who . ', hier ist die Ummah Academy. Ihre Anfrage für eine kostenlose Stunde' . $ref . ' ist bei uns eingegangen. Welche Tage und Uhrzeiten passen Ihnen?';
        case 'it':
            return 'Assalamu alaikum' . $who . ', siamo Ummah Academy. Abbiamo ricevuto la tua richiesta di lezione gratuita' . $ref . '. Quali giorni e orari ti vanno bene?';
        default:
            return 'Assalamu alaikum' . $who . ', this is Ummah Academy. We received your request for a free session' . $ref . '. Which days and times suit you?';
    }
}

/** Telegram push, best effort: a short timeout and no error ever reaches the visitor. */
function telegram_alert(string $text): void
{
    if (!is_readable(ALERTS_FILE)) {
        return;
    }
    $cfg = @include ALERTS_FILE;
    $token = is_array($cfg) ? (string) ($cfg['telegram_token'] ?? '') : '';
    $chat = is_array($cfg) ? (string) ($cfg['telegram_chat'] ?? '') : '';
    if (!preg_match('/^\d+:[A-Za-z0-9_-]{20,}$/', $token) || !preg_match('/^-?\d+$/', $chat)) {
        return;
    }
    $body = http_build_query(['chat_id' => $chat, 'text' => mb_substr($text, 0, 3500, 'UTF-8'), 'disable_web_page_preview' => 'true']);
    $url = 'https://api.telegram.org/bot' . $token . '/sendMessage';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 5]);
        @curl_exec($ch);
        curl_close($ch);
        return;
    }
    @file_get_contents($url, false, stream_context_create(['http' => ['method' => 'POST', 'header' => 'Content-Type: application/x-www-form-urlencoded', 'content' => $body, 'timeout' => 5]]));
}

function reply(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex');
    echo json_encode($body);
    exit;
}

/** Visitor text on one line: no control characters, bounded length. Anything that is not text becomes ''. */
function one_line($value, int $max): string
{
    if (!is_string($value) && !is_int($value) && !is_float($value)) {
        return '';
    }
    $clean = preg_replace('/[\x00-\x1F\x7F\x{2028}\x{2029}]+/u', ' ', (string) $value);
    return $clean === null ? '' : mb_substr(trim($clean), 0, $max, 'UTF-8');
}

/** Visitor text that may keep its line breaks. */
function paragraph($value, int $max): string
{
    if (!is_string($value)) {
        return '';
    }
    $clean = preg_replace('/[\x00-\x08\x0B-\x1F\x7F]+/u', '', str_replace(["\r\n", "\r"], "\n", $value));
    return $clean === null ? '' : mb_substr(trim($clean), 0, $max, 'UTF-8');
}

/**
 * Runs $send while holding the limits file. Returns 'sent', 'replayed', 'limited' or 'failed'.
 * If the temp folder cannot be used the message is still sent: losing a request is worse than losing
 * the limit.
 */
function guarded(string $bucket, string $submission, callable $send): string
{
    $dir = rtrim(sys_get_temp_dir(), '/\\') . '/ummah-forms-' . substr(md5(__DIR__), 0, 10);
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    $file = @fopen($dir . '/limits.json', 'c+');
    if ($file === false || !flock($file, LOCK_EX)) {
        return $send() ? 'sent' : 'failed';
    }
    try {
        $now = time();
        $state = json_decode((string) stream_get_contents($file), true);
        if (!is_array($state) || ($state['day'] ?? '') !== gmdate('Y-m-d', $now)) {
            $state = ['day' => gmdate('Y-m-d', $now), 'total' => [], 'visitors' => [], 'seen' => $state['seen'] ?? []];
        }
        $state['seen'] = array_slice($state['seen'] ?? [], -400, null, true);
        if ($submission !== '' && isset($state['seen'][$submission])) {
            return 'replayed';
        }
        // hashed: the file never holds an address
        $visitor = $bucket . ':' . hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '')[0]));
        $recent = array_values(array_filter($state['visitors'][$visitor] ?? [], static fn ($t) => $t > $now - 3600));
        if (count($recent) >= PER_VISITOR_HOUR[$bucket] || ($state['total'][$bucket] ?? 0) >= PER_DAY[$bucket]) {
            return 'limited';
        }
        if (!$send()) {
            return 'failed';
        }
        $recent[] = $now;
        $state['visitors'][$visitor] = $recent;
        $state['total'][$bucket] = ($state['total'][$bucket] ?? 0) + 1;
        if ($submission !== '') {
            $state['seen'][$submission] = $now;
        }
        ftruncate($file, 0);
        rewind($file);
        fwrite($file, json_encode($state));
        return 'sent';
    } finally {
        flock($file, LOCK_UN);
        fclose($file);
    }
}

// ── the request ─────────────────────────────────────────────
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    reply(405, ['ok' => false, 'error' => 'method']);
}
// Another website cannot send this header or a JSON body without a CORS preflight, which is never granted here.
if (($_SERVER['HTTP_X_UA_REQUEST'] ?? '') !== '1') {
    reply(400, ['ok' => false, 'error' => 'header']);
}
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
    reply(415, ['ok' => false, 'error' => 'type']);
}
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && !in_array($origin, SITE_ORIGINS, true)) {
    reply(403, ['ok' => false, 'error' => 'origin']);
}
$raw = (string) file_get_contents('php://input', false, null, 0, MAX_BODY_BYTES + 1);
if (strlen($raw) > MAX_BODY_BYTES) {
    reply(413, ['ok' => false, 'error' => 'size']);
}
$input = json_decode($raw, true);
if (!is_array($input)) {
    reply(400, ['ok' => false, 'error' => 'json']);
}
$kind = one_line($input['kind'] ?? '', 20);
if (!isset(KINDS[$kind])) {
    reply(400, ['ok' => false, 'error' => 'kind']);
}
// bot trap: real forms never fill "website"
if (one_line($input['website'] ?? '', 80) !== '') {
    reply(200, ['ok' => true]);
}

$payload = is_array($input['payload'] ?? null) ? $input['payload'] : [];
$find = static function (array $keys) use ($input, $payload): string {
    foreach ($keys as $key) {
        foreach ([$input[$key] ?? null, $payload[$key] ?? null] as $value) {
            if (is_array($value)) {
                $value = implode(', ', array_filter($value, 'is_string'));
            }
            $text = one_line($value, 300);
            if ($text !== '') {
                return $text;
            }
        }
    }
    return '';
};

$name = $find(['name', 'firstName']);
$phone = $find(['whatsappE164', 'phone', 'whatsapp']);
$email = $find(['email']);
$replyTo = filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : '';
// the placement test is anonymous by design; everything else needs a way to answer
if ($kind !== 'level-test' && $name === '' && $phone === '' && $email === '') {
    reply(400, ['ok' => false, 'error' => 'contact']);
}

// ── the message ─────────────────────────────────────────────
$lines = ['من موقع أكاديمية الأمة: ' . KINDS[$kind], ''];
foreach (FIELDS as $label => $keys) {
    $value = $find($keys);
    if ($value !== '') {
        $lines[] = $label . ': ' . $value;
    }
}
$replyLang = one_line($input['lang'] ?? '', 5);
if (!in_array($replyLang, ['en', 'ar', 'de', 'fr', 'it'], true)) {
    $replyLang = 'en';
}
$digits = preg_replace('/\D+/', '', $find(['whatsappE164']));
$waLink = '';
if (strlen($digits) >= 8) {
    $waLink = 'https://wa.me/' . $digits . '?text=' . rawurlencode(greeting($replyLang, $name, $find(['reference'])));
    $lines[] = 'رد على واتساب (الرسالة مكتوبة جاهزة): ' . $waLink;
}
// a level test's "message" only repeats the recommendation listed above
$message = $kind === 'level-test' ? '' : paragraph($input['message'] ?? '', 2000);
if ($message !== '') {
    array_push($lines, '', 'الرسالة:', $message);
}
$lines[] = '';
$lines[] = 'لغة الزائر: ' . (one_line($input['lang'] ?? '', 12) ?: 'en');
$lines[] = 'الصفحة: ' . one_line($input['source'] ?? '', 300);
$lines[] = 'وقت الإرسال (UTC): ' . gmdate('Y-m-d H:i');
if (is_array($input['attribution'] ?? null)) {
    foreach (array_slice($input['attribution'], 0, 12, true) as $key => $value) {
        $text = one_line($value, 200);
        if ($text !== '') {
            $lines[] = 'المصدر · ' . one_line((string) $key, 40) . ': ' . $text;
        }
    }
}

$about = $kind === 'level-test'
    ? trim($find(['trackLabel', 'track']) . ' ' . $find(['percent']) . '% (بدون بيانات تواصل)')
    : implode(' · ', array_filter([$name, $find(['reference']), strtoupper($replyLang)]));
$subject = '[الموقع] ' . KINDS[$kind] . ($about !== '' ? ' · ' . mb_substr($about, 0, 120, 'UTF-8') : '');

mb_internal_encoding('UTF-8');
$headers = [
    'From' => 'Ummah Academy Website <' . MAIL_FROM . '>',
    'MIME-Version' => '1.0',
    'Content-Type' => 'text/plain; charset=UTF-8',
    'Content-Transfer-Encoding' => 'base64',
];
if ($replyTo !== '') {
    $headers['Reply-To'] = $replyTo;
}

$outcome = guarded(
    $kind === 'level-test' ? 'level-test' : 'request',
    one_line($input['submissionId'] ?? '', 80),
    static fn (): bool => mail(
        MAIL_TO,
        mb_encode_mimeheader($subject, 'UTF-8', 'B', "\r\n", strlen('Subject: ')),
        chunk_split(base64_encode(implode("\r\n", $lines))),
        $headers,
        '-f' . MAIL_FROM
    )
);

if ($outcome === 'limited') {
    reply(429, ['ok' => false, 'error' => 'limit']);
}
if ($outcome === 'failed') {
    reply(502, ['ok' => false, 'error' => 'mail']);
}

// answer the visitor first, then push to Telegram (if configured) without keeping them waiting
if ($outcome === 'sent' && $kind !== 'level-test' && is_readable(ALERTS_FILE)) {
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex');
    header('Connection: close');
    $ok = json_encode(['ok' => true]);
    header('Content-Length: ' . strlen((string) $ok));
    echo $ok;
    ignore_user_abort(true);
    if (function_exists('fastcgi_finish_request')) {
        fastcgi_finish_request();
    } elseif (function_exists('litespeed_finish_request')) {
        litespeed_finish_request();
    } else {
        @ob_end_flush();
        flush();
    }
    telegram_alert(implode("\n", array_filter([
        '🔔 ' . KINDS[$kind],
        $about,
        $find(['course']) . ($find(['level']) !== '' ? ' · ' . $find(['level']) : ''),
        $find(['learner']),
        $waLink !== '' ? 'رد بضغطة واحدة: ' . $waLink : ($phone !== '' ? $phone : ''),
    ])));
    exit;
}
reply(200, ['ok' => true]);
