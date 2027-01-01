<?php
declare(strict_types=1);

require_once __DIR__ . '/webhook.php';

$body = '{"id":"evt_1","type":"trade.closed"}';
$secret = 'whsec_test';
$good = hash_hmac('sha256', $body, $secret);

assert(verify_connect_webhook($body, $good, $secret) === true, 'valid signature should verify');
assert(verify_connect_webhook($body, strtoupper($good), $secret) === true, 'uppercase hex should verify');
assert(verify_connect_webhook($body . ' ', $good, $secret) === false, 'modified body should fail');
assert(verify_connect_webhook($body, $good . 'zzzz', $secret) === false, 'trailing garbage should fail');
assert(verify_connect_webhook($body, str_repeat('é', 64), $secret) === false, 'multibyte utf8 should fail');
assert(verify_connect_webhook($body, hash_hmac('sha256', $body, ''), '') === false, 'empty secret should fail');
assert(verify_connect_webhook($body, null, $secret) === false, 'null signature should fail');

echo "php webhook verification ok\n";
