# MT4 and MT5 trade alerts for Discord and Telegram

One file. When a trade closes, Connect sends a signed webhook and this posts a line to your channel:

> Desk 1: EURUSD buy 0.5 closed at 1.1, net +178.90

```sh
export CONNECT_WEBHOOK_SECRET=...      # dashboard, Webhooks
export DISCORD_WEBHOOK_URL=...         # channel settings, Integrations
# or TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID
node alerts.mjs
```

Host it anywhere with a public HTTPS address, set that address in the [dashboard](https://connect.forexizer.com/dashboard), and send a test event from there. Alerts arrive after the sync that finds the trade: every 15 minutes on paid plans, hourly in the Sandbox. This is not a live signal feed.
