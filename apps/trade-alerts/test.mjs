// node --test apps/trade-alerts/test.mjs
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { server } from "./alerts.mjs";

test("signed trades are sent once, failures are retried", async () => {
  const sent = []; let down = true;
  const app = server({ CONNECT_WEBHOOK_SECRET: "s" }, async (text) => { if (down) throw new Error("down"); sent.push(text); }).listen(0, "127.0.0.1");
  await new Promise((r) => app.once("listening", r));
  const body = JSON.stringify({ id: "evt_1", type: "trade.closed", account: { id: "acc_1", reference: "Desk 1" }, data: { symbol: "EURUSD", side: "buy", volume: 0.5, close_price: 1.1, profit: 182.4, commission: -3.5, swap: 0 } });
  const post = async (signature) => (await fetch(`http://127.0.0.1:${app.address().port}`, { method: "POST", body, headers: { "connect-signature": signature } })).status;
  const good = createHmac("sha256", "s").update(body).digest("hex");
  assert.equal(await post("bad"), 401);
  assert.equal(await post(good), 502);
  down = false;
  assert.equal(await post(good), 200);
  assert.equal(await post(good), 200);
  assert.deepEqual(sent, ["Desk 1: EURUSD buy 0.5 closed at 1.1, net +178.90"]);
  app.close();
});
