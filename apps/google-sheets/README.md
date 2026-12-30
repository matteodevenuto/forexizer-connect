# MT4 and MT5 trades in Google Sheets

1. Connect an account in the [dashboard](https://connect.forexizer.com/dashboard) and copy its id (`acc_...`).
2. In your sheet, open Extensions, Apps Script, and paste [`Code.gs`](Code.gs).
3. In Project settings, Script properties, add `CONNECT_KEY` and `ACCOUNT_ID`.
4. Reload the sheet and choose MetaTrader, Import trades. For automatic updates, add an hourly trigger for `importTrades`.

Each import replaces the first 11 columns of the "Trades" sheet. Put formulas to the right of them or on another sheet. Anyone who can edit the sheet can open the script and see the key, so share it as view-only.
