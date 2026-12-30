// Post every closed MetaTrader trade to Discord, Telegram, or both.
// Node 18+, no dependencies.
//   CONNECT_WEBHOOK_SECRET=... DISCORD_WEBHOOK_URL=... node alerts.mjs
//   CONNECT_WEBHOOK_SECRET=... TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... node alerts.mjs
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const seen = new Set(); // ponytail: in memory, so a restart can repeat an alert. Use a database if that matters.

export function verify(raw, signature, secret) {
  const expected = createHmac("sha256", secret).update(raw).digest(), got = Buffer.from(String(signature ?? ""), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export function message({ type, account, data }) {
  const name = account.reference ?? account.id;
  if (type === "account.login_failed") return `${name}: login failed. ${data.error ?? ""}`.trim();
  if (type !== "trade.closed") return null;
  const net = data.profit + data.commission + data.swap;
  return `${name}: ${data.symbol} ${data.side} ${data.volume} closed at ${data.close_price}, net ${net >= 0 ? "+" : ""}${net.toFixed(2)}`;
}

async function send(text, env) {
  const post = async (name, url, body) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`${name} answered ${res.status}`);
  };
  await Promise.all([
    env.DISCORD_WEBHOOK_URL && post("Discord", env.DISCORD_WEBHOOK_URL, { content: text, allowed_mentions: { parse: [] } }),
    env.TELEGRAM_BOT_TOKEN && post("Telegram", `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { chat_id: env.TELEGRAM_CHAT_ID, text }),
  ]);
}

export const server = (env, deliver = send) => createServer((req, res) => {
  const chunks = []; let size = 0;
  req.on("data", (c) => { size += c.length; if (size > 1_000_000) req.destroy(); else chunks.push(c); });
  req.on("end", async () => {
    const raw = Buffer.concat(chunks);
    if (!verify(raw, req.headers["connect-signature"], env.CONNECT_WEBHOOK_SECRET)) return res.writeHead(401).end();
    const event = JSON.parse(raw), text = message(event);
    if (!text || seen.has(event.id)) return res.writeHead(200).end();
    seen.add(event.id);
    try { await deliver(text, env); res.writeHead(200).end(); }
    catch (error) { // Connect sends it again later
      seen.delete(event.id); console.error(error.message); res.writeHead(502).end();
    }
  });
});

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  if (!env.CONNECT_WEBHOOK_SECRET) throw new Error("Set CONNECT_WEBHOOK_SECRET.");
  if (!env.DISCORD_WEBHOOK_URL && !(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID)) throw new Error("Set DISCORD_WEBHOOK_URL, or TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.");
  const port = Number(env.PORT ?? 3000);
  server(env).listen(port, () => console.log(`listening on :${port}`));
}
