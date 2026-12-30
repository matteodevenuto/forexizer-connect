// node --test apps/google-sheets/test.mjs   (small stand-ins for Google's services)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

test("writes every page with net results", () => {
  let written, urls = [];
  const trade = (symbol) => ({ close_time: "2026-12-03T11:52:40Z", open_time: "2026-12-03T08:00:00Z", symbol, side: "buy", volume: 1, open_price: 1, close_price: 2, profit: 10, commission: -2, swap: -1 });
  const range = { clearContent() {}, setValues(v) { written = v; } };
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => k }) },
    UrlFetchApp: { fetch(url) { urls.push(url); const last = url.includes("cursor="); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ data: [trade(last ? "B" : "A")], next_cursor: last ? null : "n+" }) }; } },
    SpreadsheetApp: { getActive: () => ({ getSheetByName: () => null, insertSheet: () => ({ getLastRow: () => 5, getRange: () => range }) }) },
  });
  vm.runInContext(readFileSync(new URL("Code.gs", import.meta.url), "utf8") + "\nimportTrades()", context);
  assert.equal(urls.length, 2); assert.match(urls[1], /cursor=n%2B$/);
  // Through JSON: arrays made inside the vm have another realm's prototype.
  assert.deepEqual(JSON.parse(JSON.stringify(written.map((r) => [r[1], r.at(-1), r.length]))), [["symbol", "net", 11], ["A", 7, 11], ["B", 7, 11]]);
});
