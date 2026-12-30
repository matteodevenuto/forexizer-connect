# Forexizer Connect examples

Read MetaTrader 4 and 5 trade history over a REST API, with the investor (read-only) password.

[Forexizer Connect](https://connect.forexizer.com) logs in to MT4 and MT5 accounts on a schedule, reads the history and gives it back as JSON: closed trades paired from deals, deposits and withdrawals, balance and equity, all in UTC. It can't place trades. New trades arrive as signed webhooks.

Everything here runs without dependencies: Node 18+ or Python 3.10+.

| Start from | |
|---|---|
| [`sdk/python`](sdk/python) | Python client: `pip install forexizer-connect` |
| [`sdk/node`](sdk/node) | Node.js client with TypeScript types: `npm install @forexizer/connect` |
| [`apps/trade-import`](apps/trade-import) | Cron job that copies closed trades into SQLite |
| [`apps/trade-alerts`](apps/trade-alerts) | Closed trades posted to Discord or Telegram |
| [`apps/google-sheets`](apps/google-sheets) | Closed trades in a Google Sheet |
| [`skills/forexizer-connect`](skills/forexizer-connect/SKILL.md) | Skill for coding agents such as Claude Code, Codex and Cursor |

## Single-file scripts

| | Node | Python |
|---|---|---|
| Connect an account and print its trades | [`node/sync.mjs`](node/sync.mjs) | [`python/sync.py`](python/sync.py) |
| Receive and verify webhooks | [`node/webhook.mjs`](node/webhook.mjs) | [`python/webhook.py`](python/webhook.py) |

## Try it

1. Get a free API key at [connect.forexizer.com](https://connect.forexizer.com/login#sign-up). The free Sandbox covers up to 5 demo accounts.
2. Open a demo account with any MetaTrader broker and note its login, server and investor password.
3. Run:

```sh
export CONNECT_KEY=fxc_...
node node/sync.mjs mt5 12345678 Broker-Demo your-investor-password
# or
python3 python/sync.py mt5 12345678 Broker-Demo your-investor-password
```

```
status: connected
balance 10432.18 USD, equity 10518.02
2026-12-03T11:52:40Z EURUSD buy 0.5 178.90
...
```

## Webhooks

Set your endpoint URL in the [dashboard](https://connect.forexizer.com/dashboard), copy the webhook secret, then:

```sh
export CONNECT_WEBHOOK_SECRET=...
node node/webhook.mjs   # or: python3 python/webhook.py
```

Each request carries a `Connect-Signature` header: the hex HMAC-SHA256 of the raw body, keyed with your webhook secret. Check it before parsing. Events can arrive more than once, so de-duplicate on the event `id`. Send a test event from the dashboard, or with `POST /v1/webhooks/test`.

## Coding agents

```sh
npx skills add matteodevenuto/forexizer-connect-examples
```

Then ask your agent to add MetaTrader import to your app. To let it read your connected accounts, add the [MCP server](https://connect.forexizer.com/docs#agents).

## Tests

```sh
python3 -m unittest discover -s sdk/python/tests
python3 apps/trade-import/test_import.py
node --test sdk/node/test.mjs apps/trade-alerts/test.mjs apps/google-sheets/test.mjs
```

## Docs

Full API reference: [connect.forexizer.com/docs](https://connect.forexizer.com/docs). Questions: connect@forexizer.com.

MetaTrader, MT4 and MT5 are trademarks of MetaQuotes Ltd. Forexizer Connect is not affiliated with MetaQuotes.
