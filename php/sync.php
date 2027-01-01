<?php
// Connect a MetaTrader account and print its closed trades.
// PHP 8.1+, standard library only (no Composer packages required).
//   CONNECT_KEY=fxc_... php php/sync.php mt5 12345678 Broker-Demo investor-password

declare(strict_types=1);

$key = getenv('CONNECT_KEY') ?: '';
if ($key === '') {
    fwrite(STDERR, "Set CONNECT_KEY.\n");
    exit(1);
}
if ($argc < 5) {
    fwrite(STDERR, "Usage: php php/sync.php <mt4|mt5> <login> <server> <investor-password>\n");
    exit(1);
}
[$_, $platform, $login, $server, $password] = $argv;
$base = rtrim(getenv('CONNECT_BASE_URL') ?: 'https://connect.forexizer.com/v1', '/');

function connect_call(string $base, string $key, string $method, string $path, ?array $body = null, bool $allowConflict = false): array {
    $headers = [
        "Authorization: Bearer {$key}",
        'User-Agent: forexizer-connect-php-example/1.0',
    ];
    $content = null;
    if ($body !== null) {
        $headers[] = 'Content-Type: application/json';
        $content = json_encode($body, JSON_THROW_ON_ERROR);
    }
    $ctx = stream_context_create([
        'http' => [
            'method' => $method,
            'header' => implode("\r\n", $headers) . "\r\n",
            'content' => $content ?? '',
            'timeout' => 30,
            'ignore_errors' => true,
        ],
    ]);
    $raw = file_get_contents($base . $path, false, $ctx);
    if ($raw === false) {
        fwrite(STDERR, "Request failed: {$method} {$path}\n");
        exit(1);
    }
    $status = 0;
    if (!empty($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
        $status = (int) $m[1];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        fwrite(STDERR, "HTTP {$status}: non-JSON response\n");
        exit(1);
    }
    if ($status >= 200 && $status < 300) {
        return $data;
    }
    if ($allowConflict && $status === 409 && ($data['error']['code'] ?? null) === 'already_connected') {
        return $data;
    }
    $code = $data['error']['code'] ?? 'http_error';
    $msg = $data['error']['message'] ?? $raw;
    fwrite(STDERR, "{$status} {$code}: {$msg}\n");
    exit(1);
}

// 1. Connect. If already connected with the same password, 409 returns account_id.
$created = connect_call($base, $key, 'POST', '/accounts', [
    'platform' => $platform,
    'login' => $login,
    'server' => $server,
    'password' => $password,
], true);
$accountId = $created['id'] ?? ($created['error']['account_id'] ?? null);
if (!$accountId) {
    fwrite(STDERR, ($created['error']['message'] ?? 'Already connected with a different password.') . "\n");
    exit(1);
}

// 2. Wait for the first sync. In production, listen for the account.connected webhook instead.
$deadline = time() + 180;
do {
    sleep(3);
    $account = connect_call($base, $key, 'GET', '/accounts/' . rawurlencode($accountId));
    echo "status: {$account['status']}\n";
    if ($account['status'] !== 'connecting') {
        break;
    }
} while (time() < $deadline);

if (($account['status'] ?? '') !== 'connected') {
    fwrite(STDERR, ($account['error'] ?? 'Connection timed out.') . "\n");
    exit(1);
}
printf("balance %.2f %s, equity %.2f\n", $account['balance'], $account['currency'], $account['equity']);

// 3. Read every closed trade, page by page.
$cursor = null;
do {
    $params = ['limit' => 500];
    if ($cursor !== null) {
        $params['cursor'] = $cursor;
    }
    $page = connect_call($base, $key, 'GET', '/accounts/' . rawurlencode($accountId) . '/trades?' . http_build_query($params));
    foreach ($page['data'] as $t) {
        $net = $t['profit'] + $t['commission'] + $t['swap'];
        printf("%s %s %s %.2f %.2f\n", $t['close_time'], $t['symbol'], $t['side'], $t['volume'], $net);
    }
    $cursor = $page['next_cursor'] ?? null;
} while ($cursor !== null && $cursor !== '');
