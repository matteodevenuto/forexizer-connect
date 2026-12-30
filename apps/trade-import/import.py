"""Keep a SQLite copy of every connected MetaTrader account's closed trades. Safe to run from cron.
Python 3.10+, standard library only.
  CONNECT_KEY=fxc_... python3 import.py [trades.db]
"""
import json, os, sqlite3, sys, urllib.error, urllib.request
from datetime import datetime, timedelta
from urllib.parse import quote, urlencode

API = "https://connect.forexizer.com/v1"
COLUMNS = ("id", "ticket", "symbol", "side", "volume", "open_time", "open_price",
           "close_time", "close_price", "commission", "swap", "profit")


def get(path):
    request = urllib.request.Request(API + path, headers={
        "Authorization": f"Bearer {os.environ['CONNECT_KEY']}", "User-Agent": "connect-trade-import/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Connect answered {e.code}: {e.read().decode(errors='replace')[:300]}")


def import_trades(db, fetch=get):
    db.execute("""CREATE TABLE IF NOT EXISTS trades (
        account_id TEXT NOT NULL, id TEXT NOT NULL, ticket TEXT, symbol TEXT, side TEXT, volume REAL,
        open_time TEXT, open_price REAL, close_time TEXT, close_price REAL, commission REAL, swap REAL, profit REAL,
        PRIMARY KEY (account_id, id))""")
    for account in fetch("/accounts")["data"]:
        newest = db.execute("SELECT max(close_time) FROM trades WHERE account_id = ?", (account["id"],)).fetchone()[0]
        query = {"limit": 500}
        if newest:  # read the last day again: a trade can reach us after one that closed later
            query["since"] = (datetime.fromisoformat(newest.replace("Z", "+00:00")) - timedelta(days=1)).isoformat()
        rows = 0
        with db:  # one transaction per account: trades come newest first, so a half import must not be kept
            while True:
                page = fetch(f"/accounts/{quote(account['id'], safe='')}/trades?{urlencode(query)}")
                db.executemany(f"INSERT OR REPLACE INTO trades (account_id, {', '.join(COLUMNS)}) VALUES (?{', ?' * len(COLUMNS)})",
                               [(account["id"], *(trade[c] for c in COLUMNS)) for trade in page["data"]])
                rows += len(page["data"])
                if not page["next_cursor"]:
                    break
                query["cursor"] = page["next_cursor"]
        print(f"{account['login']} {account['server']}: {account['status']}, {rows} trades read")


if __name__ == "__main__":
    connection = sqlite3.connect(sys.argv[1] if len(sys.argv) > 1 else "trades.db")
    import_trades(connection)
    print("\nNet result by symbol")
    for symbol, count, net in connection.execute("""SELECT symbol, count(*), round(sum(profit + commission + swap), 2)
            FROM trades GROUP BY symbol ORDER BY 3 DESC"""):
        print(f"{symbol:<12} {count:>5} trades {net:>12.2f}")
