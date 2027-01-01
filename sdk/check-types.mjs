// Fails when the live API has a field the Node types lack, so a new field can't ship untyped.
// ponytail: property names only, not types; generate the types from OpenAPI once there are several typed clients.
import { readFileSync } from "node:fs";

const INTERFACES = { Account: "Account", Trade: "Trade", Operation: "Operation", Position: "Position", Symbol: "SymbolSpec", Day: "Day", ConnectSession: "ConnectSession" };
const res = await fetch("https://connect.forexizer.com/openapi.json", { headers: { "user-agent": "forexizer-connect-ci" }, signal: AbortSignal.timeout(15_000) });
if (!res.ok) { console.error(`Failed to fetch openapi.json: HTTP ${res.status}`); process.exit(1); }
const spec = await res.json();
const dts = readFileSync(new URL("node/index.d.ts", import.meta.url), "utf8");
const missing = [];
for (const [schema, name] of Object.entries(INTERFACES)) {
  const body = dts.match(new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n?\\}`))?.[1];
  if (!body) { missing.push(`interface ${name}`); continue; }
  for (const field of Object.keys(spec.components.schemas[schema].properties))
    if (!new RegExp(`\\b${field}\\??:`).test(body)) missing.push(`${name}.${field}`);
}
// Also check inline health fields on GET /accounts/{id}.
const healthProps = spec.paths["/accounts/{id}"]?.get?.responses?.["200"]?.content?.["application/json"]?.schema?.allOf?.[1]?.properties?.health?.properties;
if (healthProps) {
  const body = dts.match(/export interface AccountHealth \{([\s\S]*?)\n?\}/)?.[1];
  if (!body) missing.push("interface AccountHealth");
  else for (const field of Object.keys(healthProps)) if (!new RegExp(`\\b${field}\\??:`).test(body)) missing.push(`AccountHealth.${field}`);
}
if (missing.length) { console.error("Missing from sdk/node/index.d.ts:", missing.join(", ")); process.exit(1); }
console.log("Node types cover the live OpenAPI schemas.");
