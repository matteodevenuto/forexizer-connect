# forexizer-connect for Python

Read MetaTrader 4 and 5 accounts from Python on Linux, macOS or Windows. No terminal, Wine or Expert Advisor on your side. Read-only: it can't place trades. No dependencies.

```sh
pip install forexizer-connect
```

Get a free Sandbox key (5 demo accounts) at [connect.forexizer.com](https://connect.forexizer.com/login#sign-up).

```python
from forexizer_connect import Connect

connect = Connect()  # reads CONNECT_KEY
account = connect.connect_account("mt5", "12345678", "Broker-Demo", "investor-password", reference="user_42")
account = connect.wait_until_connected(account["id"])
if account["status"] != "connected":
    raise SystemExit(account["error"])

print(account["balance"], account["currency"])
for trade in connect.trades(account["id"]):  # fetches every page, newest first
    print(trade["close_time"], trade["symbol"], trade["profit"] + trade["commission"] + trade["swap"])
```

| Method | Returns |
|---|---|
| `connect_account(platform, login, server, password, reference=None, sync=None)` | the new account |
| `accounts()`, `account(id)` | accounts with status, balance and equity |
| `trades(id, since=None)`, `operations(id, since=None)`, `days(id, since=None)` | iterators over all pages |
| `positions(id)`, `symbols(id)` | lists, as of the last sync |
| `sync(id)`, `delete_account(id)`, `test_webhook(type)` | |

Failures raise `ConnectError` with `status`, `code`, `message`, and `retry_after` or `account_id` when the API sends them.

## Webhooks

```python
from forexizer_connect import verify_webhook

if not verify_webhook(raw_body, headers.get("Connect-Signature"), webhook_secret):
    return 401
```

Pass the raw bytes, before any JSON parsing. Events can repeat: de-duplicate on the event `id`.

[API docs](https://connect.forexizer.com/docs) · connect@forexizer.com

MetaTrader, MT4 and MT5 are trademarks of MetaQuotes Ltd. Forexizer Connect is not affiliated with MetaQuotes.
