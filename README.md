<h1 align="center"><img src="./banner.png" width="100%" alt="Forexizer Connect"></h1>

<p align="center">
  <strong>Automatically sync MetaTrader 4 and 5 accounts with your app.</strong><br>
  Read trades, positions, balances and equity in Python or Node.js. No local terminal required.
</p>

<p align="center">
  <a href="https://connect.forexizer.com/login#sign-up"><img src="./.github/readme/sandbox.svg" alt="Get a free API key" width="187" height="48"></a>
  <a href="https://connect.forexizer.com/docs"><img src="./.github/readme/docs.svg" alt="Read the docs" width="162" height="48"></a>
  <a href="https://www.postman.com/matteodevenuto-289e40a6-9984623/forexizer-connect/collection/af0r74y/forexizer-connect-read-only-examples"><img src="./.github/readme/postman.svg" alt="Open in Postman" width="181" height="48"></a>
</p>

<p align="center">
  <a href="#choose-a-client">SDKs</a> &nbsp;·&nbsp;
  <a href="#read-your-first-trades">Quickstart</a> &nbsp;·&nbsp;
  <a href="#example-apps">Example apps</a> &nbsp;·&nbsp;
  <a href="#test-a-webhook">Webhooks</a> &nbsp;·&nbsp;
  <a href="#coding-agents">AI agents</a> &nbsp;·&nbsp;
  <a href="https://connect.forexizer.com/api-reference">API reference</a>
</p>

## Watch the 25-second demo

A trader closes a EURUSD position. At the next scheduled sync, Connect sends a signed webhook and the dashboard adds the trade.

https://github.com/user-attachments/assets/32e021a0-95d8-4fa5-ab75-6737dd8d49ad

Connect uses the **read-only investor password** and can’t place orders. It pairs MT5 deals into closed trades and returns timestamps in UTC.

## Choose a client

| Runtime | Install | Examples |
| --- | --- | --- |
| Python 3.10+ | `pip install forexizer-connect` | [Python SDK](sdk/python) · [PyPI](https://pypi.org/project/forexizer-connect/) · [Standalone scripts](python) |
| Node.js 18+ | `npm install @forexizer/connect` | [Node.js SDK with TypeScript types](sdk/node) · [npm](https://www.npmjs.com/package/@forexizer/connect) · [Standalone scripts](node) |
| Go 1.21+ | Zero dependencies (stdlib) | [Connect & read trades](go/sync/main.go) · [Webhook receiver](go/webhook/main.go) |
| PHP 8.1+ | Zero dependencies (stdlib) | [Connect & read trades](php/sync.php) · [Webhook receiver](php/webhook.php) |
| C# / .NET 8+ | Zero dependencies (stdlib) | [Connect & read trades](csharp/Sync/Program.cs) · [Webhook receiver](csharp/Webhook/Program.cs) |

Both SDKs handle pagination and include webhook signature verification. To see the raw HTTP requests, use the [standalone scripts](#read-your-first-trades). They need no extra packages.

### Try it in Postman

Explore [seven read-only requests](https://www.postman.com/matteodevenuto-289e40a6-9984623/forexizer-connect/overview) or import the [collection JSON](connect.postman_collection.json).

1. Set `CONNECT_KEY` in a private environment.
2. Run **List accounts**. If the list is empty, [connect a demo account](#read-your-first-trades).
3. Copy an account ID into `account_id` and run **Closed trades, newest first**.

## Read your first trades

### 1. Set up your Sandbox

[Create a free Sandbox key](https://connect.forexizer.com/login#sign-up) for up to five demo accounts. From your broker, get the demo account’s login number, exact server name and **investor password**. Never use the trading password.

Clone the repository and enter your credentials at the Bash prompts. This keeps secrets out of shell history.

```bash
git clone https://github.com/matteodevenuto/forexizer-connect.git
cd forexizer-connect
read -rsp "Sandbox API key: " CONNECT_KEY && echo
export CONNECT_KEY
read -rsp "Investor password: " INVESTOR_PASSWORD && echo
```

### 2. Run one script

Replace `12345678` and `Broker-Demo` with your account details. Use `mt4` for MetaTrader 4.

> [!IMPORTANT]
> Run these examples on a trusted machine. The investor password is visible in process arguments while the script runs.

**[Python](python/sync.py)**

```bash
python3 python/sync.py mt5 12345678 "Broker-Demo" "$INVESTOR_PASSWORD"
```

**[Node.js](node/sync.mjs)**

```bash
node node/sync.mjs mt5 12345678 "Broker-Demo" "$INVESTOR_PASSWORD"
```

**[Go](go/sync/main.go)**

```bash
(cd go && go run ./sync mt5 12345678 "Broker-Demo" "$INVESTOR_PASSWORD")
```

**[PHP](php/sync.php)**

```bash
php php/sync.php mt5 12345678 "Broker-Demo" "$INVESTOR_PASSWORD"
```

**[C# / .NET 8](csharp/Sync/Program.cs)**

```bash
dotnet run --project csharp/Sync -- mt5 12345678 "Broker-Demo" "$INVESTOR_PASSWORD"
```

### 3. Check the output

The script waits for the first sync, prints the balance and equity, then reads every page of closed trades.

```text
status: connected
balance 10432.18 USD, equity 10518.02
2026-12-03T11:52:40Z EURUSD buy 0.5 178.90
```

The last line shows a **0.5-lot EURUSD buy** that closed at **11:52:40 UTC**. Net profit was **178.90 USD**, including commission and swap. If the account has no closed trades, output stops after the balance and equity.

## Example apps

| Build | How it works |
| --- | --- |
| [SQLite trade archive](apps/trade-import) | Run a cron job across all connected accounts. Trade IDs prevent duplicate rows on repeat imports. |
| [Discord or Telegram alerts](apps/trade-alerts) | Turn a signed `trade.closed` event into a channel message with the symbol, side, size and net result. |
| [Google Sheets importer](apps/google-sheets) | Import trades from the sheet menu or refresh hourly with an Apps Script trigger. |

## Test a webhook

1. In the [dashboard](https://connect.forexizer.com/dashboard), set a public HTTPS endpoint that forwards requests to local port `3000`.
2. Copy the webhook secret and start either the [Python receiver](python/webhook.py) or the [Node.js receiver](node/webhook.mjs).

```bash
read -rsp "Webhook secret: " CONNECT_WEBHOOK_SECRET && echo
export CONNECT_WEBHOOK_SECRET
python3 python/webhook.py
# Or: node node/webhook.mjs
# Or: (cd go && go run ./webhook)
# Or: php -S 127.0.0.1:3000 php/webhook.php
# Or: dotnet run --project csharp/Webhook
```

Send a test event from the dashboard or call `POST /v1/webhooks/test`. Check the receiver’s terminal for the event.

Both receivers check `Connect-Signature` against the hex HMAC-SHA256 of the raw request body before parsing JSON. They remember event IDs in memory. In production, store those IDs in a database so retries stay safe across restarts.

## Coding agents

Install the [integration skill](skills/forexizer-connect/SKILL.md) for Claude Code, Codex or Cursor.

```sh
npx skills add matteodevenuto/forexizer-connect
```

Try this prompt in your project.

> Import closed MT5 trades into SQLite. Make repeat imports safe and keep my API key on the server.

To let your agent read connected accounts, configure the [MCP server](https://connect.forexizer.com/docs#agents).

## Development

<details>
<summary><strong>Run the tests</strong></summary>

```sh
python3 -m unittest discover -s sdk/python/tests
python3 apps/trade-import/test_import.py
node --test sdk/node/test.mjs apps/trade-alerts/test.mjs apps/google-sheets/test.mjs
```

</details>

---

[MIT license](LICENSE) · [Developer guides](https://connect.forexizer.com/guides) · [System status](https://status.forexizer.com) · [connect@forexizer.com](mailto:connect@forexizer.com)

MetaTrader, MT4 and MT5 are trademarks of MetaQuotes Ltd. Forexizer Connect is not affiliated with MetaQuotes.
