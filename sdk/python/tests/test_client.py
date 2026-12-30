"""python3 -m unittest discover -s sdk/python/tests   (a local server stands in for the API)"""
import hashlib, hmac, json, pathlib, sys, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "src"))
from forexizer_connect import Connect, ConnectError, verify_webhook  # noqa: E402

seen = []


class Api(BaseHTTPRequestHandler):
    def log_message(self, *_): pass

    def answer(self, status, body=None, **headers):
        self.send_response(status)
        for k, v in headers.items(): self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        if body is not None: self.wfile.write(json.dumps(body).encode())

    def do_GET(self):
        url = urlsplit(self.path); query = parse_qs(url.query)
        seen.append((self.headers["Authorization"], self.headers["User-Agent"], self.path))
        if url.path.endswith("/trades"):
            return self.answer(200, {"data": [{"id": "b"}], "next_cursor": None} if query.get("cursor") == ["n+/="] else {"data": [{"id": "a"}], "next_cursor": "n+/="})
        self.answer(502)

    def do_POST(self):
        self.rfile.read(int(self.headers["Content-Length"] or 0))
        if self.path.endswith("/sync"): return self.answer(429, {"error": {"code": "rate_limited", "message": "Wait."}}, Retry_After="42")
        self.answer(409, {"error": {"code": "already_connected", "message": "Already.", "account_id": "acc_1"}})

    def do_DELETE(self): self.answer(204)


class ClientTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), Api)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.connect = Connect("fxc_test_x", base_url=f"http://127.0.0.1:{cls.server.server_port}/v1")

    @classmethod
    def tearDownClass(cls): cls.server.shutdown(); cls.server.server_close()

    def test_pages_and_headers(self):
        self.assertEqual([t["id"] for t in self.connect.trades("acc/1", since="2026-12-01T00:00:00Z")], ["a", "b"])
        auth, agent, path = seen[-1]
        self.assertEqual(auth, "Bearer fxc_test_x")
        self.assertTrue(agent.startswith("forexizer-connect-python/"))
        self.assertIn("/accounts/acc%2F1/trades", path)
        self.assertIn("since=2026-12-01", path)

    def test_errors(self):
        with self.assertRaises(ConnectError) as e: self.connect.connect_account("mt5", "1", "Demo", "x")
        self.assertEqual((e.exception.code, e.exception.account_id), ("already_connected", "acc_1"))
        with self.assertRaises(ConnectError) as e: self.connect.sync("acc_1")
        self.assertEqual(e.exception.retry_after, 42)
        with self.assertRaises(ConnectError) as e: self.connect.account("acc_1")
        self.assertEqual((e.exception.status, e.exception.code), (502, "http_error"))
        self.assertIsNone(self.connect.delete_account("acc_1"))

    def test_webhook(self):
        good = hmac.new(b"s", b"{}", hashlib.sha256).hexdigest()
        self.assertTrue(verify_webhook(b"{}", good, "s"))
        for bad in (None, "", "é", good[:-1] + "x"): self.assertFalse(verify_webhook(b"{}", bad, "s"))
        with self.assertRaises(ValueError): verify_webhook(b"{}", good, "")


if __name__ == "__main__": unittest.main()
