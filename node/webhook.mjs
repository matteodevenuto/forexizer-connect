// Receive Forexizer Connect webhooks and verify their signature.
// Node 18+, no dependencies.
//   CONNECT_WEBHOOK_SECRET=... node webhook.mjs
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = process.env.CONNECT_WEBHOOK_SECRET;
const seen = new Set(); // use your database in production: events can arrive more than once

export function verify(rawBody, signature) {
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return typeof signature === "string" && signature.length === expected.length &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks); // verify the raw bytes, before any JSON parsing
    if (!verify(raw, req.headers["connect-signature"])) return res.writeHead(401).end();
    const event = JSON.parse(raw);
    res.writeHead(200).end(); // answer within 10 seconds, then do the work
    if (seen.has(event.id)) return;
    seen.add(event.id);
    if (event.type === "trade.closed") console.log(event.account.reference, event.data.symbol, event.data.profit);
    else console.log(event.type, event.account.id);
  });
}).listen(3000, () => console.log("listening on :3000"));
