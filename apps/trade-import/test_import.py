"""python3 apps/trade-import/test_import.py"""
import importlib, pathlib, sqlite3, sys
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import_trades = importlib.import_module("import").import_trades
trade = lambda id, day: dict(id=id, ticket=id, symbol="EURUSD", side="buy", volume=1, open_time="x", open_price=1,
                             close_time=f"2026-12-{day}T10:00:00Z", close_price=1, commission=-1, swap=0, profit=5)
queries = []


def fake(path):
    if path == "/accounts":
        return {"data": [dict(id="acc_1", login="1", server="Demo", status="connected")]}
    query = parse_qs(urlsplit(path).query); queries.append(query)
    return {"data": [trade("a", "03")], "next_cursor": None} if "cursor" in query else {"data": [trade("b", "05")], "next_cursor": "n"}


db = sqlite3.connect(":memory:")


def broken(path):
    if "cursor" in path: raise OSError("connection lost")
    return fake(path)


try: import_trades(db, broken)
except OSError: pass
assert db.execute("SELECT count(*) FROM trades").fetchone()[0] == 0, "a half import must not be kept"
import_trades(db, fake); import_trades(db, fake)
assert db.execute("SELECT count(*), sum(profit) FROM trades").fetchone() == (2, 10), "a second run must not duplicate"
assert queries[-1]["since"] == ["2026-12-04T10:00:00+00:00"], queries[-1]
print("ok")
