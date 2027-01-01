// Forexizer Connect: read MetaTrader 4 and 5 accounts over HTTPS. Node 18+, no dependencies.
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";

const VERSION = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
const HEX_64 = /^[0-9a-f]{64}$/i;

export class ConnectError extends Error {
  constructor(status, code, message, accountId, retryAfter) {
    super(`${status} ${code}: ${message}`);
    this.name = "ConnectError";
    Object.assign(this, { status, code, accountId, retryAfter });
  }
}

export class Connect {
  #key; #base; #timeout; #retries;
  constructor({ key = process.env.CONNECT_KEY, baseUrl = "https://connect.forexizer.com/v1", timeout = 30_000, retries = 2 } = {}) {
    if (!key) throw new TypeError("Pass an API key or set CONNECT_KEY.");
    this.#key = key; this.#base = baseUrl.replace(/\/+$/, ""); this.#timeout = timeout; this.#retries = retries;
  }

  async #call(method, path, body, { signal } = {}) {
    const maxRetries = method === "GET" ? this.#retries : 0;
    for (let attempt = 0; ; attempt++) {
      const timeoutSignal = AbortSignal.timeout(this.#timeout);
      const combined = signal && AbortSignal.any ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal;
      const headers = { Authorization: `Bearer ${this.#key}`, "User-Agent": `forexizer-connect-node/${VERSION}` };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const res = await fetch(this.#base + path, {
        method, body: body !== undefined ? JSON.stringify(body) : undefined, signal: combined, headers,
      });
      const text = await res.text();
      if (res.ok) return text ? JSON.parse(text) : undefined;
      let error = {};
      try { const parsed = JSON.parse(text).error; if (parsed && typeof parsed === "object") error = parsed; } catch {}
      const retry = Number(res.headers.get("retry-after"));
      if (attempt < maxRetries && (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504)) {
        const delayMs = Number.isFinite(retry) && retry > 0 && retry <= 10 ? retry * 1000 : 300 * (attempt + 1);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw new ConnectError(res.status, error.code ?? "http_error", error.message ?? res.statusText, error.account_id, retry || undefined);
    }
  }
  #account(id, sub = "") { return `/accounts/${encodeURIComponent(id)}${sub}`; }
  async *#pages(path, { since, limit = 500, status } = {}) {
    let cursor;
    do {
      const query = new URLSearchParams({ limit: String(limit), ...(since && { since }), ...(status && { status }), ...(cursor && { cursor }) });
      const page = await this.#call("GET", `${path}?${query}`);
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
  async waitUntilConnected(id, { timeout = 180_000, interval = 3000, signal } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      signal?.throwIfAborted?.();
      const account = await this.#call("GET", this.#account(id), undefined, { signal });
      if (account.status !== "connecting") return account;
      if (Date.now() >= deadline) throw new Error(`${id} is still connecting after ${timeout / 1000} s`);
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  trades(id, options) { return this.#pages(this.#account(id, "/trades"), options); }
  operations(id, options) { return this.#pages(this.#account(id, "/operations"), options); }
  days(id, options) { return this.#pages(this.#account(id, "/days"), options); }
  async positions(id) { return (await this.#call("GET", this.#account(id, "/positions"))).data; }
  async symbols(id) { return (await this.#call("GET", this.#account(id, "/symbols"))).data; }
  async brokers() { return (await this.#call("GET", "/brokers")).data; }
  brokerSymbols(broker) { return this.#call("GET", `/brokers/${encodeURIComponent(broker)}/symbols`); }
  webhookEvents(options) { return this.#pages("/webhooks/events", options); }
  replayWebhookEvent(id) { return this.#call("POST", `/webhooks/events/${encodeURIComponent(id)}/replay`); }
  testWebhook(type = "trade.closed") { return this.#call("POST", "/webhooks/test", { type }); }
  createConnectSession(input = {}) {
    const body = { ...input, ...(input.login !== undefined && input.login !== null ? { login: String(input.login) } : {}) };
    return this.#call("POST", "/connect-sessions", body);
  }
  connectSession(id) { return this.#call("GET", `/connect-sessions/${encodeURIComponent(id)}`); }
  async revokeConnectSession(id) { await this.#call("DELETE", `/connect-sessions/${encodeURIComponent(id)}`); }
}

/** Check the Connect-Signature header against the raw request body, before parsing it. */
export function verifyWebhook(rawBody, signature, secret) {
  if (!secret) throw new TypeError("The webhook secret is empty.");
  if (typeof signature !== "string" || !HEX_64.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest(), got = Buffer.from(signature, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Verify the HMAC-SHA256 signature on a hosted connection return_url callback. */
export function verifyConnectCallback(urlOrParams, secret, { maxAgeSeconds = 300, now = Date.now() } = {}) {
  if (!secret) throw new TypeError("The webhook secret is empty.");
  let params;
  if (urlOrParams instanceof URL) params = urlOrParams.searchParams;
  else if (urlOrParams instanceof URLSearchParams) params = urlOrParams;
  else if (typeof urlOrParams === "string") {
    try { params = new URL(urlOrParams, "https://connect.invalid").searchParams; } catch { return false; }
  } else if (urlOrParams && typeof urlOrParams === "object") {
    params = new URLSearchParams(Object.entries(urlOrParams).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
  } else return false;
  const sessionId = params.get("session_id") ?? "";
  const status = params.get("status") ?? "";
  const accountId = params.get("account_id") ?? "";
  const reference = params.get("reference") ?? "";
  const ts = params.get("ts") ?? "";
  const signature = params.get("signature");
  if (!sessionId || !status || !/^\d+$/.test(ts)) return false;
  if (maxAgeSeconds > 0 && Math.abs(now / 1000 - Number(ts)) > maxAgeSeconds) return false;
  return verifyWebhook(`${sessionId}:${status}:${accountId}:${reference}:${ts}`, signature, secret);
}
