using System.Security.Cryptography;
using System.Text;
namespace Simon.Fleet.UnitTests.Support;
/// <summary>Builds arbitrary (including malformed) HS256-signed tokens for negative tests, independent of ManualJwt.Issue.</summary>
public static class TokenForge {
    public const string Secret = "unit-test-secret-unit-test-secret-0123";
    public static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public static string B64(string s) => B64(Encoding.UTF8.GetBytes(s));
    public static string Sign(string signingInput, string secret = Secret) => B64(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.ASCII.GetBytes(signingInput)));
    public const string GoodHeader = "{\"alg\":\"HS256\",\"typ\":\"JWT\"}";
    public static string Payload(DateTimeOffset now, string? sub = null, string role = "Admin", string iss = "simon-fleet", string aud = "simon-clients",
        long? iat = null, long? nbf = null, long? exp = null) {
        var n = now.ToUnixTimeSeconds();
        return $"{{\"sub\":\"{sub ?? Guid.NewGuid().ToString()}\",\"role\":\"{role}\",\"iss\":\"{iss}\",\"aud\":\"{aud}\",\"iat\":{iat ?? n},\"nbf\":{nbf ?? n},\"exp\":{exp ?? n + 3600}}}";
    }
    /// <summary>Signs with the given secret over the raw header/payload JSON text.</summary>
    public static string Make(string headerJson, string payloadJson, string secret = Secret) {
        var input = B64(headerJson) + "." + B64(payloadJson);
        return input + "." + Sign(input, secret);
    }
}
