# Import MT4 and MT5 trades into a database

A cron job that keeps a SQLite copy of the closed trades from every account on your Connect key. Runs again safely: trades are matched by id, and an import that stops halfway leaves nothing behind.

```sh
export CONNECT_KEY=fxc_test_...
python3 import.py trades.db
```

Connect accounts first with [`python/sync.py`](../../python/sync.py) or from the [dashboard](https://connect.forexizer.com/dashboard). For your own product, copy `import_trades` and swap SQLite for your database.
