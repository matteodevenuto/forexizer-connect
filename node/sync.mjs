// Connect a MetaTrader account and print its closed trades.
// Node 18+, no dependencies.
//   CONNECT_KEY=fxc_... node sync.mjs mt5 12345678 Broker-Demo investor-password
const api = "https://connect.forexizer.com/v1";
const headers = { Authorization: `Bearer ${process.env.CONNECT_KEY}`, "Content-Type": "application/json" };
const [platform, login, server, password] = process.argv.slice(2);

async function call(path, init = {}) {
  const res = await fetch(api + path, { headers, ...init });
  const body = await res.json();
  if (!res.ok && body.error?.code !== "already_connected") throw new Error(`${res.status} ${body.error?.code}: ${body.error?.message}`);
  return body;
}

// 1. Connect. If it's already connected with the same password, the 409 tells us its id.
const created = await call("/accounts", { method: "POST", body: JSON.stringify({ platform, login, server, password }) });
const id = created.id ?? created.error?.account_id;
if (!id) throw new Error(created.error?.message ?? "Already connected with a different password.");

// 2. Wait for the first sync. In production, listen for the account.connected webhook instead.
let account;
do {
  await new Promise((r) => setTimeout(r, 3000));
  account = await call(`/accounts/${id}`);
  console.log("status:", account.status);
} while (account.status === "connecting");
if (account.status !== "connected") throw new Error(account.error);
console.log(`balance ${account.balance} ${account.currency}, equity ${account.equity}`);

// 3. Read every closed trade, page by page.
let cursor = "";
do {
  const page = await call(`/accounts/${id}/trades?limit=500${cursor ? `&cursor=${cursor}` : ""}`);
  for (const t of page.data) console.log(t.close_time, t.symbol, t.side, t.volume, (t.profit + t.commission + t.swap).toFixed(2));
  cursor = page.next_cursor;
} while (cursor);
