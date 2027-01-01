using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

public static partial class ConnectWebhook
{
    [GeneratedRegex("^[0-9a-fA-F]{64}$")]
    private static partial Regex Hex64();

    public static bool Verify(byte[] rawBody, string? signature, string? secret)
    {
        if (string.IsNullOrEmpty(secret) || string.IsNullOrEmpty(signature) || !Hex64().IsMatch(signature))
            return false;
        var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), rawBody);
        var given = Convert.FromHexString(signature);
        return CryptographicOperations.FixedTimeEquals(given, expected);
    }
}
