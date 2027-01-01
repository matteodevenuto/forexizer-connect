"""Forexizer Connect: read MetaTrader 4 and 5 accounts over HTTPS. Standard library only."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request
from typing import Any, Iterator, Mapping
from urllib.parse import parse_qs, quote, urlencode, urlsplit

__version__ = "0.3.0"
__all__ = ["Connect", "ConnectError", "verify_webhook", "verify_connect_callback"]


class ConnectError(Exception):
    """An error answer from the API. `code` is stable; `account_id` is set on some 409 already_connected errors."""

    def __init__(self, status: int, code: str, message: str, account_id: str | None = None, retry_after: int | None = None):
        super().__init__(f"{status} {code}: {message}")
        self.status, self.code, self.message = status, code, message
        self.account_id, self.retry_after = account_id, retry_after


class Connect:
    """key defaults to the CONNECT_KEY environment variable. Keep it on your server."""

    def __init__(self, key: str | None = None, base_url: str = "https://connect.forexizer.com/v1", timeout: float = 30, retries: int = 2):
        self._key = key or os.environ.get("CONNECT_KEY", "")
        if not self._key:
            raise ValueError("Pass an API key or set CONNECT_KEY.")
        self._base, self._timeout, self._retries = base_url.rstrip("/"), timeout, retries

    def _call(self, method: str, path: str, body: dict | None = None) -> Any:
        headers = {"Authorization": f"Bearer {self._key}", "User-Agent": f"forexizer-connect-python/{__version__}"}
        if body is not None:
            headers["Content-Type"] = "application/json"
        max_retries = self._retries if method == "GET" else 0
        for attempt in range(max_retries + 1):
            request = urllib.request.Request(
                self._base + path, method=method, data=None if body is None else json.dumps(body).encode(), headers=headers)
            try:
                with urllib.request.urlopen(request, timeout=self._timeout) as response:
                    raw = response.read()
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as e:
                try:
                    parsed = json.loads(e.read()).get("error")
                    error = parsed if isinstance(parsed, dict) else {}
                except (ValueError, KeyError, TypeError, AttributeError):
                    error = {}
                retry_hdr = ((e.headers.get("Retry-After") if e.headers else None) or "").strip()
                retry_after = int(retry_hdr) if retry_hdr.isdigit() else None
                if attempt < max_retries and e.code in (429, 502, 503, 504):
                    delay = retry_after if (retry_after and retry_after <= 10) else 0.3 * (attempt + 1)
                    time.sleep(delay)
                    continue
                raise ConnectError(e.code, error.get("code", "http_error"), error.get("message", str(e.reason)),
                                   error.get("account_id"), retry_after) from None

    def _account(self, account_id: str, sub: str = "") -> str:
        return f"/accounts/{quote(account_id, safe='')}{sub}"

    def _pages(self, path: str, since: str | None = None, limit: int = 500, status: str | None = None) -> Iterator[dict]:
        cursor = None
        while True:
            query = {"limit": limit, **({"since": since} if since else {}), **({"status": status} if status else {}), **({"cursor": cursor} if cursor else {})}
            page = self._call("GET", path + "?" + urlencode(query))
            yield from page["data"]
            cursor = page["next_cursor"]
            if not cursor:
                return

    # Accounts
    def connect_account(self, platform: str, login: str | int, server: str, password: str,
                        reference: str | None = None, sync: str | None = None) -> dict:
        """password is the investor (read-only) password. The first sync starts at once."""
        body = {"platform": platform, "login": str(login), "server": server, "password": password,
                "reference": reference, "sync": sync}
        return self._call("POST", "/accounts", {k: v for k, v in body.items() if v is not None})

    def accounts(self) -> list[dict]:
        return self._call("GET", "/accounts")["data"]

    def account(self, account_id: str) -> dict:
        return self._call("GET", self._account(account_id))

    def delete_account(self, account_id: str) -> None:
        """Deletes the account, its stored password and its data from Connect."""
        self._call("DELETE", self._account(account_id))

    def sync(self, account_id: str) -> None:
        """Queue a sync now. At most once a minute per account."""
        self._call("POST", self._account(account_id, "/sync"))

    def wait_until_connected(self, account_id: str, timeout: float = 180, interval: float = 3) -> dict:
        """Poll until the first sync ends. In production, use the account.connected webhook instead."""
        deadline = time.monotonic() + timeout
        while True:
            account = self.account(account_id)
            if account["status"] != "connecting":
                return account
            if time.monotonic() >= deadline:
                raise TimeoutError(f"{account_id} is still connecting after {timeout:g} s")
            time.sleep(interval)

    # Data. trades, operations and days are iterators that fetch further pages as you go, newest first.
    def trades(self, account_id: str, since: str | None = None, limit: int = 500) -> Iterator[dict]:
        return self._pages(self._account(account_id, "/trades"), since=since, limit=limit)

    def operations(self, account_id: str, since: str | None = None, limit: int = 500) -> Iterator[dict]:
        return self._pages(self._account(account_id, "/operations"), since=since, limit=limit)

    def days(self, account_id: str, since: str | None = None, limit: int = 500) -> Iterator[dict]:
        return self._pages(self._account(account_id, "/days"), since=since, limit=limit)

    def positions(self, account_id: str) -> list[dict]:
        return self._call("GET", self._account(account_id, "/positions"))["data"]

    def symbols(self, account_id: str) -> list[dict]:
        return self._call("GET", self._account(account_id, "/symbols"))["data"]

    def brokers(self) -> list[dict]:
        return self._call("GET", "/brokers")["data"]

    def broker_symbols(self, broker: str) -> dict:
        return self._call("GET", f"/brokers/{quote(broker, safe='')}/symbols")

    def webhook_events(self, since: str | None = None, status: str | None = None, limit: int = 500) -> Iterator[dict]:
        return self._pages("/webhooks/events", since=since, status=status, limit=limit)

    def replay_webhook_event(self, event_id: str) -> dict:
        return self._call("POST", f"/webhooks/events/{quote(event_id, safe='')}/replay")

    def test_webhook(self, event_type: str = "trade.closed") -> dict:
        return self._call("POST", "/webhooks/test", {"type": event_type})

    # Hosted connection sessions
    def create_connect_session(
        self,
        *,
        reference: str | None = None,
        platform: str | None = None,
        login: str | int | None = None,
        server: str | None = None,
        brand_name: str | None = None,
        brand_logo_url: str | None = None,
        sync: str | None = None,
        return_url: str | None = None,
        allowed_origin: str | None = None,
        expires_in_seconds: int | None = None,
    ) -> dict:
        """Create a single-use hosted connection link so your backend never touches broker passwords."""
        fields: dict[str, Any] = {
            "reference": reference,
            "platform": platform,
            "login": None if login is None else str(login),
            "server": server,
            "brand_name": brand_name,
            "brand_logo_url": brand_logo_url,
            "sync": sync,
            "return_url": return_url,
            "allowed_origin": allowed_origin,
            "expires_in_seconds": expires_in_seconds,
        }
        return self._call("POST", "/connect-sessions", {k: v for k, v in fields.items() if v is not None})

    def connect_session(self, session_id: str) -> dict:
        return self._call("GET", f"/connect-sessions/{quote(session_id, safe='')}")

    def revoke_connect_session(self, session_id: str) -> None:
        self._call("DELETE", f"/connect-sessions/{quote(session_id, safe='')}")


def verify_webhook(raw_body: bytes, signature: str | None, secret: str) -> bool:
    """Check the Connect-Signature header against the raw request body, before parsing it."""
    if not secret:
        raise ValueError("The webhook secret is empty.")
    if not signature or len(signature) != 64:
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature.lower().encode(), expected.encode())


def verify_connect_callback(
    url_or_params: str | Mapping[str, str | None],
    secret: str,
    max_age_seconds: int = 300,
    now: float | None = None,
) -> bool:
    """Verify the HMAC-SHA256 signature on a hosted connection return_url callback."""
    if not secret:
        raise ValueError("The webhook secret is empty.")
    if isinstance(url_or_params, str):
        query = urlsplit(url_or_params).query if ("?" in url_or_params or "://" in url_or_params) else url_or_params.lstrip("?")
        parsed = {k: v[0] for k, v in parse_qs(query, keep_blank_values=True).items() if v}
    elif isinstance(url_or_params, Mapping):
        parsed = {str(k): ("" if v is None else str(v)) for k, v in url_or_params.items()}
    else:
        return False
    session_id = parsed.get("session_id", "")
    status = parsed.get("status", "")
    account_id = parsed.get("account_id", "")
    reference = parsed.get("reference", "")
    ts = parsed.get("ts", "")
    signature = parsed.get("signature")
    if not session_id or not status or not ts.isdigit():
        return False
    now_s = time.time() if now is None else now
    if max_age_seconds > 0 and abs(now_s - int(ts)) > max_age_seconds:
        return False
    canonical = f"{session_id}:{status}:{account_id}:{reference}:{ts}".encode()
    return verify_webhook(canonical, signature, secret)
