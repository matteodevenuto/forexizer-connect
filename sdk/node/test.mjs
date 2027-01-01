import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { Connect, ConnectError, verifyConnectCallback, verifyWebhook } from "./index.js";

let server, connect; const seen = [];
before(async () => {
  server = createServer((req, res) => {
    seen.push([req.headers.authorization, req.url]);
    const url = new URL(req.url, "http://x"), send = (status, body, headers) => res.writeHead(status, headers).end(body && JSON.stringify(body));
    if (req.method === "DELETE") return send(204);
    if (url.pathname === "/v1/connect-sessions" && req.method === "POST") return send(201, { id: "cs_1", url: "https://connect.forexizer.com/connect#cst_abc", status: "open" });
    if (url.pathname === "/v1/connect-sessions/cs_1" && req.method === "GET") return send(200, { id: "cs_1", status: "completed", account_id: "acc_1" });
    if (url.pathname.endsWith("/sync")) return send(429, { error: { code: "rate_limited", message: "Wait." } }, { "retry-after": "42" });
    if (req.method === "POST") return send(409, { error: { code: "already_connected", message: "Already.", account_id: "acc_1" } });
    if (url.pathname.endsWith("/trades")) return send(200, url.searchParams.get("cursor") === "n+/=" ? { data: [{ id: "b" }], next_cursor: null } : { data: [{ id: "a" }], next_cursor: "n+/=" });
    res.writeHead(502).end("<html>");
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  connect = new Connect({ key: "fxc_test_x", baseUrl: `http://127.0.0.1:${server.address().port}/v1/` });
});
after(() => server.close());

test("reads every page", async () => {
  const ids = [];
  for await (const t of connect.trades("acc/1", { since: "2026-12-01T00:00:00Z" })) ids.push(t.id);
  assert.deepEqual(ids, ["a", "b"]);
  assert.equal(seen.at(-1)[0], "Bearer fxc_test_x");
  assert.match(seen.at(-1)[1], /accounts\/acc%2F1\/trades\?.*since=2026-12-01/);
});
test("errors carry the API's code", async () => {
  await assert.rejects(connect.connectAccount({ platform: "mt5", login: 1, server: "D", password: "x" }), (e) => e instanceof ConnectError && e.code === "already_connected" && e.accountId === "acc_1");
  await assert.rejects(connect.sync("a"), (e) => e.retryAfter === 42);
  await assert.rejects(connect.account("a"), (e) => e.status === 502 && e.code === "http_error");
  assert.equal(await connect.deleteAccount("a"), undefined);
});
test("webhook signatures", () => {
  const good = createHmac("sha256", "s").update("{}").digest("hex");
  assert.equal(verifyWebhook("{}", good, "s"), true);
  for (const bad of [undefined, "", "é", good.slice(0, -1) + "x", good + "zz"]) assert.equal(verifyWebhook("{}", bad, "s"), false);
  assert.throws(() => verifyWebhook("{}", good, ""));
});
test("hosted connect sessions and callback signatures", async () => {
  const created = await connect.createConnectSession({ reference: "u1", platform: "mt5", login: 12345 });
  assert.equal(created.id, "cs_1");
  assert.equal((await connect.connectSession("cs_1")).account_id, "acc_1");
  assert.equal(await connect.revokeConnectSession("cs_1"), undefined);

  const now = 1_767_276_000_000, ts = String(Math.floor(now / 1000));
  const sig = createHmac("sha256", "whsec_test").update(`cs_1:completed:acc_1:u1:${ts}`).digest("hex");
  const cb = `https://app.example.com/cb?session_id=cs_1&status=completed&account_id=acc_1&reference=u1&ts=${ts}&signature=${sig}`;
  assert.equal(verifyConnectCallback(cb, "whsec_test", { now }), true);
  assert.equal(verifyConnectCallback(cb.replace("acc_1", "acc_2"), "whsec_test", { now }), false);
  assert.equal(verifyConnectCallback(cb, "whsec_test", { now: now + 600_000 }), false);
  const cancelSig = createHmac("sha256", "whsec_test").update(`cs_1:cancelled::u1:${ts}`).digest("hex");
  assert.equal(verifyConnectCallback({ session_id: "cs_1", status: "cancelled", reference: "u1", ts, signature: cancelSig }, "whsec_test", { now }), true);
});
