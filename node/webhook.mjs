// Receive Forexizer Connect webhooks and verify their signature.
// Node 18+, no dependencies.
//   CONNECT_WEBHOOK_SECRET=... node webhook.mjs
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = process.env.CONNECT_WEBHOOK_SECRET;
if (!secret) throw new Error("Set CONNECT_WEBHOOK_SECRET.");
const seen = new Set(); // use your database in production: events can arrive more than once
const HEX_64 = /^[0-9a-f]{64}$/i;

export function verify(rawBody, signature) {
  if (!secret || typeof signature !== "string" || !HEX_64.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  return timingSafeEqual(Buffer.from(signature, "hex"), expected);
}

createServer((req, res) => {
  const chunks = []; let size = 0;
  req.on("data", (c) => { size += c.length; if (size > 1_000_000) { res.writeHead(413).end(); req.destroy(); } else chunks.push(c); });
  req.on("end", () => {
    if (res.writableEnded) return;
    const raw = Buffer.concat(chunks); // verify the raw bytes, before any JSON parsing
    if (!verify(raw, req.headers["connect-signature"])) return res.writeHead(401).end();
    let event;
    try { event = JSON.parse(raw); } catch { return res.writeHead(400).end(); }
    res.writeHead(200).end(); // answer within 10 seconds, then do the work
    if (!event.replay && seen.has(event.id)) return;
    seen.add(event.id);
    if (event.type === "trade.closed") {
      const net = event.data.profit + event.data.commission + event.data.swap;
      console.log(event.account.reference, event.data.symbol, net.toFixed(2));
    } else console.log(event.type, event.account.id);
  });
}).listen(3000, () => console.log("listening on :3000"));
