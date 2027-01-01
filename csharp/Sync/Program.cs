// Connect a MetaTrader account and print its closed trades.
// .NET 8+, standard library only.
//   CONNECT_KEY=fxc_... dotnet run --project csharp/Sync -- mt5 12345678 Broker-Demo investor-password

using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

var key = Environment.GetEnvironmentVariable("CONNECT_KEY");
if (string.IsNullOrEmpty(key)) { Console.Error.WriteLine("Set CONNECT_KEY."); return 1; }
if (args.Length < 4) { Console.Error.WriteLine("Usage: dotnet run --project csharp/Sync -- <mt4|mt5> <login> <server> <investor-password>"); return 1; }

var (platform, login, server, password) = (args[0], args[1], args[2], args[3]);
var baseUrl = (Environment.GetEnvironmentVariable("CONNECT_BASE_URL") ?? "https://connect.forexizer.com/v1").TrimEnd('/');

using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", key);
http.DefaultRequestHeaders.UserAgent.ParseAdd("forexizer-connect-csharp-example/1.0");

async Task<JsonElement> CallAsync(HttpMethod method, string path, object? payload = null, bool allowConflict = false)
{
    using var req = new HttpRequestMessage(method, baseUrl + path);
    if (payload is not null)
        req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
    using var res = await http.SendAsync(req);
    var raw = await res.Content.ReadAsStringAsync();
    using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(raw) ? "{}" : raw);
    var root = doc.RootElement.Clone();
    if (res.IsSuccessStatusCode) return root;
    if (allowConflict && res.StatusCode == HttpStatusCode.Conflict
        && root.TryGetProperty("error", out var err)
        && err.TryGetProperty("code", out var code)
        && code.GetString() == "already_connected")
        return root;
    var errCode = root.TryGetProperty("error", out var e) && e.TryGetProperty("code", out var c) ? c.GetString() : "http_error";
    var errMsg = root.TryGetProperty("error", out var e2) && e2.TryGetProperty("message", out var m) ? m.GetString() : raw;
    throw new Exception($"{(int)res.StatusCode} {errCode}: {errMsg}");
}

// 1. Connect. If already connected with the same password, 409 returns account_id.
var created = await CallAsync(HttpMethod.Post, "/accounts", new { platform, login, server, password }, allowConflict: true);
var accountId = created.TryGetProperty("id", out var idEl) ? idEl.GetString()
    : created.TryGetProperty("error", out var errEl) && errEl.TryGetProperty("account_id", out var aidEl) ? aidEl.GetString()
    : null;
if (string.IsNullOrEmpty(accountId)) { Console.Error.WriteLine("Already connected with a different password."); return 1; }

// 2. Wait for the first sync. In production, listen for the account.connected webhook instead.
var deadline = DateTimeOffset.UtcNow.AddMinutes(3);
JsonElement account;
while (true)
{
    await Task.Delay(TimeSpan.FromSeconds(3));
    account = await CallAsync(HttpMethod.Get, $"/accounts/{Uri.EscapeDataString(accountId)}");
    var status = account.GetProperty("status").GetString();
    Console.WriteLine($"status: {status}");
    if (status != "connecting") break;
    if (DateTimeOffset.UtcNow > deadline) { Console.Error.WriteLine("Timed out waiting to connect."); return 1; }
}
if (account.GetProperty("status").GetString() != "connected")
{
    Console.Error.WriteLine(account.GetProperty("error").GetString());
    return 1;
}
Console.WriteLine($"balance {account.GetProperty("balance").GetDouble():F2} {account.GetProperty("currency").GetString()}, equity {account.GetProperty("equity").GetDouble():F2}");

// 3. Read every closed trade, page by page.
string? cursor = null;
do
{
    var qs = cursor is null ? "limit=500" : $"limit=500&cursor={Uri.EscapeDataString(cursor)}";
    var page = await CallAsync(HttpMethod.Get, $"/accounts/{Uri.EscapeDataString(accountId)}/trades?{qs}");
    foreach (var t in page.GetProperty("data").EnumerateArray())
    {
        var net = t.GetProperty("profit").GetDouble() + t.GetProperty("commission").GetDouble() + t.GetProperty("swap").GetDouble();
        Console.WriteLine($"{t.GetProperty("close_time").GetString()} {t.GetProperty("symbol").GetString()} {t.GetProperty("side").GetString()} {t.GetProperty("volume").GetDouble():F2} {net:F2}");
    }
    cursor = page.TryGetProperty("next_cursor", out var nc) && nc.ValueKind == JsonValueKind.String ? nc.GetString() : null;
} while (!string.IsNullOrEmpty(cursor));

return 0;
