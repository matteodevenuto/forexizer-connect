"""Receive Forexizer Connect webhooks and verify their signature.
Python 3.10+, standard library only.
  CONNECT_WEBHOOK_SECRET=... python3 webhook.py
"""
import hashlib, hmac, json, os
from http.server import BaseHTTPRequestHandler, HTTPServer

SECRET = os.environ.get("CONNECT_WEBHOOK_SECRET", "").encode()
MAX_BODY = 1_000_000
seen = set()  # use your database in production: events can arrive more than once


def verify(raw_body: bytes, signature: str | None) -> bool:
    if not SECRET or not signature:
        return False
    expected = hmac.new(SECRET, raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature, expected)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        if length < 0 or length > MAX_BODY:
            self.send_response(413); self.end_headers(); return
        raw = self.rfile.read(length)  # verify the raw bytes, before parsing
        if not verify(raw, self.headers.get("Connect-Signature")):
            self.send_response(401); self.end_headers(); return
        try:
            event = json.loads(raw)
        except ValueError:
            self.send_response(400); self.end_headers(); return
        self.send_response(200); self.end_headers()  # answer within 10 seconds, then do the work
        if not event.get("replay") and event["id"] in seen:
            return
        seen.add(event["id"])
        if event["type"] == "trade.closed":
            d = event["data"]
            net = d["profit"] + d["commission"] + d["swap"]
            print(event["account"]["reference"], d["symbol"], f"{net:.2f}")
        else:
            print(event["type"], event["account"]["id"])


if __name__ == "__main__":
    if not SECRET:
        raise SystemExit("Set CONNECT_WEBHOOK_SECRET.")
    print("listening on :3000")
    HTTPServer(("", 3000), Handler).serve_forever()
