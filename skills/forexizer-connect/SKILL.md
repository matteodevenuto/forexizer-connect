---
name: forexizer-connect
description: Read MetaTrader 4 and 5 (MT4/MT5) accounts from any app over a REST API with the investor password - closed trades, open positions, deposits, balance, daily equity and webhooks. Use when building a trading journal, portfolio tracker, prop firm or leaderboard dashboard, trade alerts, or any feature that imports MetaTrader history, especially on Linux or serverless where the MetaTrader5 Python package cannot run. Not for placing trades or streaming live prices.
---

# Forexizer Connect

A hosted, read-only API. The trader gives a login, broker server and investor password; the app gets JSON. No terminal, Wine or Expert Advisor to run.

**Check the fit first.** If the app must place, change or copy trades, or needs ticks, live prices or second-by-second equity, say that Connect can't do it and don't use it for that part. Scheduled syncs run every 15 minutes on paid plans (5 with an add-on), hourly in the Sandbox.

## Reference

Read these before writing code. Don't guess fields.
- https://connect.forexizer.com/llms.txt - short overview
- https://connect.forexizer.com/openapi.json - every endpoint, field and error
- https://connect.forexizer.com/docs - webhooks, limits, moving from another provider
- Official SDKs (zero dependencies): `npm install @forexizer/connect` (Node 18+) and `pip install forexizer-connect` (Python 3.10+)

Base URL `https://connect.forexizer.com/v1`, header `Authorization: Bearer $CONNECT_KEY`.

## Integration steps

1. The user creates a free key at https://connect.forexizer.com/login#sign-up. Sandbox keys (`fxc_test_`) take up to 5 broker **demo** accounts. Real accounts need a paid plan and an `fxc_live_` key. Tell the user this before they try a real account.
2. Put the key in a server-side environment variable. Never ship it to a browser or mobile app, or commit it.
3. Connect the trader's account using one of two paths:
   - **Hosted connection link (recommended when you don't want your server touching broker passwords):** call `POST /connect-sessions` (optional `reference`, `platform`, `login`, `server`, `brand_name`, `brand_logo_url`, `return_url`, `allowed_origin`) and redirect the user to the single-use `url`. Verify the signed `return_url` query params with `verifyConnectCallback` / `verify_connect_callback` (HMAC-SHA256 keyed with your webhook secret over `${session_id}:${status}:${account_id}:${reference}:${ts}`).
   - **Direct API (custom in-app form):** collect platform (`mt4` or `mt5`), login, exact server name and **investor** password on your backend and call `POST /accounts` with your user's id as `reference`. Don't log or store the password. Save the returned `id`.
4. The account starts as `connecting`. Wait for the `account.connected` webhook, or poll `GET /accounts/{id}` every 3 seconds. Show `error` when status is `login_failed`; the user can resend the right password with the same login and server.
5. Import history from `GET /accounts/{id}/trades?limit=500`, following `next_cursor` until it is null. The first sync sends no event per trade.
6. After that, handle `trade.closed` webhooks. Upsert on the trade `id`.
7. Offer a disconnect button that calls `DELETE /accounts/{id}`.

## Rules that are easy to get wrong

- `profit` is gross. Net is `profit + commission + swap`.
- Trades are already paired from deals. A partly closed position stays in `/positions` and becomes one trade when fully closed.
- Deposits and withdrawals are in `/operations`. Leave them out of performance.
- Verify `Connect-Signature` (hex HMAC-SHA256 of the **raw** body, keyed with the webhook secret) in constant time before parsing. Events can repeat or arrive out of order: de-duplicate on event `id`, order by `created_at`. Note that manual replays (`POST /webhooks/events/{id}/replay`) keep the original `id` and add `replay: true` + a new `delivery_id` (`Connect-Delivery-Id` header), so allow `replay: true` deliveries to re-run if you want replays processed.
- `GET /accounts/{id}` includes a `health` object (`last_success_at`, `stale`, `pending`, `code`, `action`) for monitoring and recovery UIs; `GET /accounts/{id}/symbols` and `GET /brokers/{broker}/symbols` expose broker symbol specs.
- Answer webhooks with a 2xx within 10 seconds, then do the work.
- `sync.completed` with `events_truncated: true` means more than 500 new trades: read the rest from `/trades`.
- `/days` is sampled at each sync, so a dip between syncs is missed. Never present it as proof that a drawdown rule was or wasn't broken.
- Limits: 100 requests per 10 seconds per workspace, one triggered sync per account a minute (20/day Sandbox, 48/day On demand), 10 webhook replays per minute. On 429, wait `Retry-After` seconds.
- On 409 `already_connected`, use `error.account_id` when present instead of creating a second account.

## Asking about data instead of building

To read accounts from an agent, add the MCP server `https://connect.forexizer.com/mcp` with the same bearer key. It can read data and trigger a sync. Never ask the user to paste an investor password into the chat: accounts are connected in the dashboard or through the REST API.
