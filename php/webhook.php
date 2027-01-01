<?php
// Receive Forexizer Connect webhooks and verify their signature.
// PHP 8.1+, standard library only.
//   CONNECT_WEBHOOK_SECRET=... php -S 127.0.0.1:3000 php/webhook.php

declare(strict_types=1);

function verify_connect_webhook(string $rawBody, ?string $signature, string $secret): bool {
    if ($secret === '' || $signature === null || !preg_match('/^[0-9a-f]{64}$/i', $signature)) {
        return false;
    }
    $expected = hash_hmac('sha256', $rawBody, $secret);
    return hash_equals($expected, strtolower($signature));
}

if (PHP_SAPI !== 'cli') {
    $secret = getenv('CONNECT_WEBHOOK_SECRET') ?: '';
    if ($secret === '') {
        http_response_code(500);
        exit('CONNECT_WEBHOOK_SECRET is not set.');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        http_response_code(405);
        exit;
    }
    $raw = file_get_contents('php://input', false, null, 0, 1_000_001);
    if ($raw === false || strlen($raw) > 1_000_000) {
        http_response_code(413);
        exit;
    }
    $signature = $_SERVER['HTTP_CONNECT_SIGNATURE'] ?? null;
    if (!verify_connect_webhook($raw, $signature, $secret)) {
        http_response_code(401);
        exit;
    }
    $event = json_decode($raw, true);
    if (!is_array($event)) {
        http_response_code(400);
        exit;
    }
    http_response_code(200);
    // In production, de-duplicate on $event['id'] in your database (handle $event['replay'] === true if desired).
    if (($event['type'] ?? '') === 'trade.closed') {
        $d = $event['data'] ?? [];
        $net = ($d['profit'] ?? 0) + ($d['commission'] ?? 0) + ($d['swap'] ?? 0);
        error_log(sprintf('%s %s %.2f', $event['account']['reference'] ?? $event['account']['id'] ?? '', $d['symbol'] ?? '', $net));
    } else {
        error_log(($event['type'] ?? 'unknown') . ' ' . ($event['account']['id'] ?? ''));
    }
}
