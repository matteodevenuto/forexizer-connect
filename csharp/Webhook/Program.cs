// Receive Forexizer Connect webhooks and verify their signature.
// .NET 8+, standard library only.
//   CONNECT_WEBHOOK_SECRET=... dotnet run --project csharp/Webhook

using System.Collections.Concurrent;
using System.Text.Json;

var secret = Environment.GetEnvironmentVariable("CONNECT_WEBHOOK_SECRET");
if (string.IsNullOrEmpty(secret)) throw new InvalidOperationException("Set CONNECT_WEBHOOK_SECRET.");

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 1_000_000);
var app = builder.Build();
var seen = new ConcurrentDictionary<string, byte>(); // use your database in production

app.MapPost("/", async (HttpRequest req) =>
{
    using var ms = new MemoryStream();
    await req.Body.CopyToAsync(ms);
    var raw = ms.ToArray();
    if (!ConnectWebhook.Verify(raw, req.Headers["Connect-Signature"].FirstOrDefault(), secret))
        return Results.Unauthorized();

    JsonDocument doc;
    try { doc = JsonDocument.Parse(raw); }
    catch (JsonException) { return Results.BadRequest(); }

    using (doc)
    {
        var root = doc.RootElement;
        var id = root.GetProperty("id").GetString() ?? "";
        var replay = root.TryGetProperty("replay", out var r) && r.ValueKind == JsonValueKind.True;
        if (!replay && !seen.TryAdd(id, 0)) return Results.Ok();
        var type = root.GetProperty("type").GetString();
        var account = root.GetProperty("account");
        if (type == "trade.closed")
        {
            var data = root.GetProperty("data");
            var net = data.GetProperty("profit").GetDouble() + data.GetProperty("commission").GetDouble() + data.GetProperty("swap").GetDouble();
            var label = account.TryGetProperty("reference", out var refEl) && refEl.ValueKind == JsonValueKind.String ? refEl.GetString() : account.GetProperty("id").GetString();
            Console.WriteLine($"{label} {data.GetProperty("symbol").GetString()} {net:F2}");
        }
        else
        {
            Console.WriteLine($"{type} {account.GetProperty("id").GetString()}");
        }
    }
    return Results.Ok();
});

app.Run("http://127.0.0.1:3000");
