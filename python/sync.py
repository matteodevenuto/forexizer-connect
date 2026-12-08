"""Connect a MetaTrader account and print its closed trades.
Python 3.10+, standard library only.
  CONNECT_KEY=fxc_... python3 sync.py mt5 12345678 Broker-Demo investor-password
"""
import json, os, sys, time, urllib.error, urllib.request

API = "https://connect.forexizer.com/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['CONNECT_KEY']}", "Content-Type": "application/json"}


def call(path, method="GET", body=None):
    req = urllib.request.Request(API + path, method=method, headers=HEADERS,
                                 data=json.dumps(body).encode() if body else None)
    try:
        with urllib.request.urlopen(req) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        err = json.load(e)
        if err["error"]["code"] == "already_connected":
            return err
        raise SystemExit(f"{e.code} {err['error']['code']}: {err['error']['message']}")


platform, login, server, password = sys.argv[1:5]

# 1. Connect. If it's already connected with the same password, the 409 tells us its id.
created = call("/accounts", "POST", {"platform": platform, "login": login, "server": server, "password": password})
account_id = created.get("id") or created.get("error", {}).get("account_id")
if not account_id:
    raise SystemExit(created["error"]["message"])

# 2. Wait for the first sync. In production, listen for the account.connected webhook instead.
while True:
    time.sleep(3)
    account = call(f"/accounts/{account_id}")
    print("status:", account["status"])
    if account["status"] != "connecting":
        break
if account["status"] != "connected":
    raise SystemExit(account["error"])
print(f"balance {account['balance']} {account['currency']}, equity {account['equity']}")

# 3. Read every closed trade, page by page.
cursor = ""
while True:
    page = call(f"/accounts/{account_id}/trades?limit=500" + (f"&cursor={cursor}" if cursor else ""))
    for t in page["data"]:
        print(t["close_time"], t["symbol"], t["side"], t["volume"], round(t["profit"] + t["commission"] + t["swap"], 2))
    cursor = page["next_cursor"]
    if not cursor:
        break
