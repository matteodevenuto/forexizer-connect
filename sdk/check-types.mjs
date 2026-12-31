// Fails when the live API has a field the Node types lack, so a new field can't ship untyped.
// ponytail: property names only, not types; generate the types from OpenAPI once there are several typed clients.
import { readFileSync } from "node:fs";

const INTERFACES = { Account: "Account", Trade: "Trade", Operation: "Operation", Position: "Position", Symbol: "SymbolSpec", Day: "Day" };
const spec = await (await fetch("https://connect.forexizer.com/openapi.json", { headers: { "user-agent": "forexizer-connect-ci" } })).json();
const dts = readFileSync(new URL("node/index.d.ts", import.meta.url), "utf8");
const missing = [];
for (const [schema, name] of Object.entries(INTERFACES)) {
  const body = dts.match(new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n?\\}`))?.[1];
  if (!body) { missing.push(`interface ${name}`); continue; }
  for (const field of Object.keys(spec.components.schemas[schema].properties))
    if (!new RegExp(`\\b${field}\\??:`).test(body)) missing.push(`${name}.${field}`);
}
if (missing.length) { console.error("Missing from sdk/node/index.d.ts:", missing.join(", ")); process.exit(1); }
console.log("Node types cover the live OpenAPI schemas.");
