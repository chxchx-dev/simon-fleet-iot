using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
/// <summary>Outcome of a successful token validation: the principal and the token expiry (UTC).</summary>
public sealed record JwtValidation(ClaimsPrincipal Principal, DateTimeOffset ExpiresAt);
/// <summary>
/// Manual HS256 JWT built only on .NET crypto primitives (no JwtBearer / JwtSecurityTokenHandler / JWT libraries).
/// Algorithm is fixed to HS256; header must be exactly {alg,typ}; signature is checked in constant time before any JSON parsing.
/// </summary>
public sealed class ManualJwt(string secret, TimeProvider clock) {
    public const string Issuer = "simon-fleet", Audience = "simon-clients";
    public const int MaxTokenLength = 4096, MaxLifetimeSeconds = 3600;
    private readonly byte[] key = Encoding.UTF8.GetBytes(secret);
    private static string Encode(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');
    private static byte[] Decode(string s) {
        if (s.Length == 0 || s.Any(c => !(char.IsAsciiLetterOrDigit(c) || c=='-' || c=='_'))) throw new FormatException();
        var result=Convert.FromBase64String(s.Replace('-','+').Replace('_','/') + new string('=', (4-s.Length%4)%4));
        if(Encode(result)!=s) throw new FormatException(); // reject non-canonical encodings
        return result;
    }
    public string Issue(User user) {
        var now=clock.GetUtcNow().ToUnixTimeSeconds();
        var header=Encode(JsonSerializer.SerializeToUtf8Bytes(new { alg="HS256", typ="JWT" }));
        var payload=Encode(JsonSerializer.SerializeToUtf8Bytes(new { sub=user.Id.ToString(), role=user.Role, iss=Issuer, aud=Audience, iat=now, nbf=now, exp=now+MaxLifetimeSeconds }));
        var input=header+"."+payload;
        return input+"."+Encode(HMACSHA256.HashData(key,Encoding.ASCII.GetBytes(input)));
    }
    public JwtValidation? Validate(string token) {
        try {
            if(token.Length > MaxTokenLength || key.Length < 32) return null;
            var p=token.Split('.'); if(p.Length!=3) return null;
            var sig=Decode(p[2]);
            if(!CryptographicOperations.FixedTimeEquals(sig,HMACSHA256.HashData(key,Encoding.ASCII.GetBytes(p[0]+"."+p[1])))) return null;
            using var h=JsonDocument.Parse(Decode(p[0])); using var d=JsonDocument.Parse(Decode(p[1]));
            var a=h.RootElement; var c=d.RootElement;
            if(a.ValueKind!=JsonValueKind.Object || c.ValueKind!=JsonValueKind.Object) return null;
            if(a.EnumerateObject().Count()!=2 || c.EnumerateObject().Select(x=>x.Name).Distinct().Count()!=c.EnumerateObject().Count()) return null;
            if(a.GetProperty("alg").GetString()!="HS256" || a.GetProperty("typ").GetString()!="JWT") return null;
            if(c.GetProperty("iss").GetString()!=Issuer || c.GetProperty("aud").GetString()!=Audience) return null;
            var now=clock.GetUtcNow().ToUnixTimeSeconds(); var exp=c.GetProperty("exp").GetInt64(); var nbf=c.GetProperty("nbf").GetInt64(); var iat=c.GetProperty("iat").GetInt64();
            if(exp<=now || nbf>now || iat>now || exp<=nbf || exp-iat>MaxLifetimeSeconds) return null;
            if(!Guid.TryParse(c.GetProperty("sub").GetString(),out var id) || id==Guid.Empty) return null;
            var role=c.GetProperty("role").GetString(); if(role is not (Roles.Admin or Roles.Operator or Roles.SuperAdmin)) return null;
            var principal=new ClaimsPrincipal(new ClaimsIdentity([new(ClaimTypes.NameIdentifier,id.ToString()),new(ClaimTypes.Role,role)],"ManualJwt"));
            return new JwtValidation(principal,DateTimeOffset.FromUnixTimeSeconds(exp));
        } catch(Exception e) when(e is FormatException or JsonException or InvalidOperationException or KeyNotFoundException or OverflowException or ArgumentException) { return null; }
    }
}
