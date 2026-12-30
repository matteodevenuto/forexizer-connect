# @forexizer/connect

Read MetaTrader 4 and 5 accounts from Node.js on any OS. No terminal, Wine or Expert Advisor on your side. Read-only: it can't place trades. Typed, no dependencies, Node 18+.

```sh
npm install @forexizer/connect
```

Get a free Sandbox key (5 demo accounts) at [connect.forexizer.com](https://connect.forexizer.com/login#sign-up). Keep it on your server, never in a browser or mobile app.

```js
import { Connect } from "@forexizer/connect";

const connect = new Connect(); // reads CONNECT_KEY
const { id } = await connect.connectAccount({
  platform: "mt5", login: "12345678", server: "Broker-Demo", password: "investor-password", reference: "user_42",
});
const account = await connect.waitUntilConnected(id);
if (account.status !== "connected") throw new Error(account.error);

for await (const t of connect.trades(id)) { // fetches every page, newest first
  console.log(t.close_time, t.symbol, t.profit + t.commission + t.swap);
}
```

Also: `accounts()`, `account(id)`, `operations(id)`, `days(id)`, `positions(id)`, `symbols(id)`, `sync(id)`, `deleteAccount(id)`, `testWebhook(type)`. Failures throw `ConnectError` with `status`, `code`, and `retryAfter` or `accountId` when the API sends them.

## Webhooks

```js
import { verifyWebhook } from "@forexizer/connect";

if (!verifyWebhook(rawBody, req.headers["connect-signature"], process.env.CONNECT_WEBHOOK_SECRET)) return res.writeHead(401).end();
```

Pass the raw body, before any JSON parsing. Events can repeat: de-duplicate on the event `id`.

[API docs](https://connect.forexizer.com/docs) · connect@forexizer.com

MetaTrader, MT4 and MT5 are trademarks of MetaQuotes Ltd. Forexizer Connect is not affiliated with MetaQuotes.
