using System.Security.Cryptography;
using System.Text;

var body = Encoding.UTF8.GetBytes("""{"id":"evt_1","type":"trade.closed"}""");
var secret = "whsec_test";
var good = Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), body)).ToLowerInvariant();

void Assert(bool cond, string msg) { if (!cond) throw new Exception(msg); }

Assert(ConnectWebhook.Verify(body, good, secret), "valid signature should verify");
Assert(ConnectWebhook.Verify(body, good.ToUpperInvariant(), secret), "uppercase hex should verify");
Assert(!ConnectWebhook.Verify(Encoding.UTF8.GetBytes("""{"id":"evt_1","type":"trade.closed"} """), good, secret), "modified body should fail");
Assert(!ConnectWebhook.Verify(body, good + "zzzz", secret), "trailing garbage should fail");
Assert(!ConnectWebhook.Verify(body, new string('é', 64), secret), "multibyte utf8 should fail");
Assert(!ConnectWebhook.Verify(body, Convert.ToHexString(HMACSHA256.HashData(Array.Empty<byte>(), body)).ToLowerInvariant(), ""), "empty secret should fail");
Assert(!ConnectWebhook.Verify(body, null, secret), "null signature should fail");

Console.WriteLine("csharp webhook verification ok");
