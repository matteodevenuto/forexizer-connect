// Fill a "Trades" sheet with the closed trades of one MetaTrader account.
// Setup: see README.md. Runs from the "MetaTrader" menu or an hourly trigger.
const API = "https://connect.forexizer.com/v1";
const COLUMNS = ["close_time", "symbol", "side", "volume", "open_time", "open_price", "close_price", "profit", "commission", "swap"];

function onOpen() {
  SpreadsheetApp.getUi().createMenu("MetaTrader").addItem("Import trades", "importTrades").addToUi();
}

function importTrades() {
  const settings = PropertiesService.getScriptProperties();
  const key = settings.getProperty("CONNECT_KEY"), account = settings.getProperty("ACCOUNT_ID");
  if (!key || !account) throw new Error("Add CONNECT_KEY and ACCOUNT_ID in Project settings, Script properties.");
  const trades = [];
  let cursor = null;
  do {
    const url = `${API}/accounts/${encodeURIComponent(account)}/trades?limit=500` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
    const response = UrlFetchApp.fetch(url, { headers: { Authorization: `Bearer ${key}` }, muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) throw new Error(`Connect answered ${response.getResponseCode()}: ${response.getContentText().slice(0, 200)}`);
    const page = JSON.parse(response.getContentText());
    trades.push(...page.data);
    cursor = page.next_cursor;
  } while (cursor);

  const rows = [[...COLUMNS, "net"], ...trades.map((t) => [...COLUMNS.map((c) => c.endsWith("_time") ? new Date(t[c]) : t[c]), t.profit + t.commission + t.swap])];
  const book = SpreadsheetApp.getActive();
  const sheet = book.getSheetByName("Trades") || book.insertSheet("Trades");
  // Only these columns are replaced, and only once every page has arrived. Your own columns to the right stay.
  if (sheet.getLastRow()) sheet.getRange(1, 1, sheet.getLastRow(), rows[0].length).clearContent();
  sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
}
