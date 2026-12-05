"""Receive Forexizer Connect webhooks and verify their signature.
Python 3.10+, standard library only.
  CONNECT_WEBHOOK_SECRET=... python3 webhook.py
"""
import hashlib, hmac, json, os
from http.server import BaseHTTPRequestHandler, HTTPServer

SECRET = os.environ.get("CONNECT_WEBHOOK_SECRET", "").encode()
seen = set()  # use your database in production: events can arrive more than once


def verify(raw_body: bytes, signature: str | None) -> bool:
    expected = hmac.new(SECRET, raw_body, hashlib.sha256).hexdigest()
    return signature is not None and hmac.compare_digest(signature, expected)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))  # verify the raw bytes, before parsing
        if not verify(raw, self.headers.get("Connect-Signature")):
            self.send_response(401); self.end_headers(); return
        self.send_response(200); self.end_headers()  # answer within 10 seconds, then do the work
        event = json.loads(raw)
        if event["id"] in seen:
            return
        seen.add(event["id"])
        if event["type"] == "trade.closed":
            print(event["account"]["reference"], event["data"]["symbol"], event["data"]["profit"])
        else:
            print(event["type"], event["account"]["id"])


if __name__ == "__main__":
    print("listening on :3000")
    HTTPServer(("", 3000), Handler).serve_forever()
