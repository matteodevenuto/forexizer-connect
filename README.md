<h1 align="center"><img src="./banner.png" width="100%" alt="Forexizer Connect"></h1>

<p align="center">
  <strong>Read MetaTrader 4 and 5 accounts from Python or Node.js.</strong><br>
  Get closed trades, open positions, balance and equity without running a MetaTrader terminal.
</p>

<p align="center">
  <a href="https://connect.forexizer.com/login#sign-up"><strong>Get a free Sandbox key</strong></a> ·
  <a href="https://connect.forexizer.com/docs">Documentation</a> ·
  <a href="https://connect.forexizer.com/api-reference">API reference</a> ·
  <a href="#example-apps">Example apps</a>
</p>

[Forexizer Connect](https://connect.forexizer.com) uses the **read-only investor password** to sync accounts. It can’t place orders. Connect pairs MT5 deals into closed trades, reports times in UTC and sends signed webhooks when new trades sync.

https://github.com/user-attachments/assets/1880b253-3e1f-47b7-869b-23e967ed63cf

## Choose a client

| Runtime | Install | Examples |
| --- | --- | --- |
| Python 3.10+ | `pip install forexizer-connect` | [Python SDK](sdk/python) · [PyPI](https://pypi.org/project/forexizer-connect/) |
| Node.js 18+ | `npm install @forexizer/connect` | [Node.js SDK with TypeScript types](sdk/node) · [npm](https://www.npmjs.com/package/@forexizer/connect) |

Both clients handle pagination and verify webhook signatures. To see the HTTP requests directly, try the standalone scripts below. They need no packages.

### Try it in Postman

Import the [read-only collection](connect.postman_collection.json). Set `CONNECT_KEY` in a private environment and run the first request. Copy a connected account’s ID into `account_id` to explore trades, positions and balances. If the list is empty, connect a demo account below first.

## Read your first trades

[Create a free Sandbox key](https://connect.forexizer.com/login#sign-up) for up to five demo accounts. From your broker, get the demo account’s login number, exact server name and **investor password**. Never use the trading password.

Clone the repository and enter your credentials at the Bash prompts. This keeps secrets out of shell history.

```bash
git clone https://github.com/matteodevenuto/forexizer-connect.git
cd forexizer-connect
read -rsp "Sandbox API key: " CONNECT_KEY && echo
export CONNECT_KEY
read -rsp "Investor password: " INVESTOR_PASSWORD && echo
```

Replace `12345678` and `Broker-Demo` with your account details. Use `mt4` for MetaTrader 4. Run **one** of these scripts on a trusted machine, since the password is visible in process arguments while the script runs.

**[Python](python/sync.py)**

```bash
python3 python/sync.py mt5 12345678 "Broker-Demo" "$INVESTOR_PASSWORD"
```

**[Node.js](node/sync.mjs)**

```bash
node node/sync.mjs mt5 12345678 "Broker-Demo" "$INVESTOR_PASSWORD"
```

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
# Or run: node node/webhook.mjs
```

Send a test event from the dashboard or call `POST /v1/webhooks/test`. Check the receiver’s terminal for the event.

Both receivers check `Connect-Signature` against the hex HMAC-SHA256 of the raw request body before parsing JSON. They remember event IDs in memory. In production, store those IDs in a database so retries stay safe across restarts.

## Coding agents

Install the [integration skill](skills/forexizer-connect/SKILL.md) for Claude Code, Codex or Cursor.

```sh
npx skills add matteodevenuto/forexizer-connect
```

Try asking your agent to “Import closed MT5 trades into SQLite and make repeat imports safe.” To give it read access to connected accounts, configure the [MCP server](https://connect.forexizer.com/docs#agents).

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
