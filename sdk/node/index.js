// Forexizer Connect: read MetaTrader 4 and 5 accounts over HTTPS. Node 18+, no dependencies.
import { createHmac, timingSafeEqual } from "node:crypto";

export class ConnectError extends Error {
  constructor(status, code, message, accountId, retryAfter) {
    super(`${status} ${code}: ${message}`);
    this.name = "ConnectError";
    Object.assign(this, { status, code, accountId, retryAfter });
  }
}

export class Connect {
  #key; #base; #timeout;
  constructor({ key = process.env.CONNECT_KEY, baseUrl = "https://connect.forexizer.com/v1", timeout = 30_000 } = {}) {
    if (!key) throw new TypeError("Pass an API key or set CONNECT_KEY.");
    this.#key = key; this.#base = baseUrl.replace(/\/+$/, ""); this.#timeout = timeout;
  }

  async #call(method, path, body) {
    const res = await fetch(this.#base + path, {
      method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(this.#timeout),
      headers: { Authorization: `Bearer ${this.#key}`, "Content-Type": "application/json", "User-Agent": "forexizer-connect-node/0.1.0" },
    });
    const text = await res.text();
    if (res.ok) return text ? JSON.parse(text) : undefined;
    let error = {};
    try { error = JSON.parse(text).error ?? {}; } catch {}
    const retry = Number(res.headers.get("retry-after"));
    throw new ConnectError(res.status, error.code ?? "http_error", error.message ?? res.statusText, error.account_id, retry || undefined);
  }
  #account(id, sub = "") { return `/accounts/${encodeURIComponent(id)}${sub}`; }
  async *#pages(id, sub, { since } = {}) {
    let cursor;
    do {
      const query = new URLSearchParams({ limit: "500", ...(since && { since }), ...(cursor && { cursor }) });
      const page = await this.#call("GET", `${this.#account(id, sub)}?${query}`);
      yield* page.data;
      cursor = page.next_cursor;
    } while (cursor);
  }

  connectAccount({ platform, login, server, password, reference, sync }) {
    return this.#call("POST", "/accounts", { platform, login: String(login), server, password, reference, sync });
  }
  async accounts() { return (await this.#call("GET", "/accounts")).data; }
  account(id) { return this.#call("GET", this.#account(id)); }
  async deleteAccount(id) { await this.#call("DELETE", this.#account(id)); }
  async sync(id) { await this.#call("POST", this.#account(id, "/sync")); }
  async waitUntilConnected(id, { timeout = 180_000, interval = 3000 } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const account = await this.account(id);
      if (account.status !== "connecting") return account;
      if (Date.now() >= deadline) throw new Error(`${id} is still connecting after ${timeout / 1000} s`);
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  trades(id, options) { return this.#pages(id, "/trades", options); }
  operations(id, options) { return this.#pages(id, "/operations", options); }
  days(id, options) { return this.#pages(id, "/days", options); }
  async positions(id) { return (await this.#call("GET", this.#account(id, "/positions"))).data; }
  async symbols(id) { return (await this.#call("GET", this.#account(id, "/symbols"))).data; }
  testWebhook(type = "trade.closed") { return this.#call("POST", "/webhooks/test", { type }); }
}

/** Check the Connect-Signature header against the raw request body, before parsing it. */
export function verifyWebhook(rawBody, signature, secret) {
  if (!secret) throw new TypeError("The webhook secret is empty.");
  if (typeof signature !== "string") return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest(), got = Buffer.from(signature, "hex");
  return signature.length === 64 && got.length === expected.length && timingSafeEqual(got, expected);
}
