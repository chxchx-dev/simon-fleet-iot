using Simon.Fleet.Domain;
using Simon.Fleet.Infrastructure;
using Simon.Fleet.UnitTests.Support;
using System.Security.Claims;
using Xunit;
using static Simon.Fleet.UnitTests.Support.TokenForge;
namespace Simon.Fleet.UnitTests.Security;
public class ManualJwtTests {
    private readonly TestClock clock = new();
    private readonly ManualJwt jwt;
    public ManualJwtTests() => jwt = new ManualJwt(Secret, clock);
    private string Good(Func<string, string>? tweakPayload = null, string header = GoodHeader, string? secret = null) {
        var payload = Payload(clock.Now); return Make(header, tweakPayload?.Invoke(payload) ?? payload, secret ?? Secret);
    }

    [Fact] public void IssuedTokenValidatesWithPrincipalAndExpiry() {
        var id = Guid.NewGuid(); var token = jwt.Issue(new User { Id = id, Role = "Operator" });
        var result = jwt.Validate(token)!;
        Assert.Equal(id.ToString(), result.Principal.FindFirst(ClaimTypes.NameIdentifier)?.Value);
        Assert.True(result.Principal.IsInRole("Operator")); Assert.False(result.Principal.IsInRole("Admin"));
        Assert.Equal(clock.Now.AddHours(1), result.ExpiresAt);
    }
    [Fact] public void HandForgedGoodTokenIsAccepted() => Assert.NotNull(jwt.Validate(Good())); // validates the TokenForge helper itself

    // ---- time claims
    [Fact] public void SuperAdminRoleIsAccepted() { var r = jwt.Validate(jwt.Issue(new User { Id = Guid.NewGuid(), Role = "SuperAdmin" })); Assert.NotNull(r); Assert.True(r!.Principal.IsInRole("SuperAdmin")); Assert.False(r.Principal.IsInRole("Admin")); }
    [Fact] public void ExpiredAtExactExpiryIsRejected() { var t = jwt.Issue(new User { Id = Guid.NewGuid(), Role = "Admin" }); clock.Advance(TimeSpan.FromHours(1)); Assert.Null(jwt.Validate(t)); }
    [Fact] public void ValidOneSecondBeforeExpiry() { var t = jwt.Issue(new User { Id = Guid.NewGuid(), Role = "Admin" }); clock.Advance(TimeSpan.FromSeconds(3599)); Assert.NotNull(jwt.Validate(t)); }
    [Fact] public void ExpInThePastIsRejected() => Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, exp: clock.Now.ToUnixTimeSeconds() - 1))));
    [Fact] public void NbfInTheFutureIsRejected() => Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, nbf: clock.Now.ToUnixTimeSeconds() + 60))));
    [Fact] public void IatInTheFutureIsRejected() => Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, iat: clock.Now.ToUnixTimeSeconds() + 60))));
    [Fact] public void LifetimeOverOneHourIsRejected() { var n = clock.Now.ToUnixTimeSeconds(); Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, exp: n + 3601)))); }
    [Fact] public void LifetimeExactlyOneHourIsAccepted() { var n = clock.Now.ToUnixTimeSeconds(); Assert.NotNull(jwt.Validate(Make(GoodHeader, Payload(clock.Now, exp: n + 3600)))); }
    [Fact] public void ExpNotAfterNbfIsRejected() { var n = clock.Now.ToUnixTimeSeconds(); Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, nbf: n, exp: n)))); }
    [Fact] public void FractionalExpIsRejected() => Assert.Null(jwt.Validate(Good(p => p.Replace("\"exp\":", "\"exp\":1.5e9,\"x\":"))));

    // ---- header / algorithm
    [Theory]
    [InlineData("{\"alg\":\"none\",\"typ\":\"JWT\"}")]
    [InlineData("{\"alg\":\"HS512\",\"typ\":\"JWT\"}")]
    [InlineData("{\"alg\":\"HS384\",\"typ\":\"JWT\"}")]
    [InlineData("{\"alg\":\"RS256\",\"typ\":\"JWT\"}")]
    [InlineData("{\"alg\":\"hs256\",\"typ\":\"JWT\"}")]
    [InlineData("{\"alg\":null,\"typ\":\"JWT\"}")]
    [InlineData("{\"alg\":256,\"typ\":\"JWT\"}")]
    [InlineData("{\"alg\":\"HS256\",\"typ\":\"jwt\"}")]
    [InlineData("{\"alg\":\"HS256\",\"typ\":\"JWS\"}")]
    [InlineData("{\"alg\":\"HS256\"}")]
    [InlineData("{\"alg\":\"HS256\",\"typ\":\"JWT\",\"kid\":\"1\"}")]
    [InlineData("{\"alg\":\"HS256\",\"typ\":\"JWT\",\"jku\":\"http://evil\"}")]
    [InlineData("{\"alg\":\"HS256\",\"alg\":\"none\"}")]
    [InlineData("[]")]
    [InlineData("\"HS256\"")]
    public void BadHeaderIsRejectedEvenWithValidSignature(string header) => Assert.Null(jwt.Validate(Good(header: header)));
    [Fact] public void AlgNoneWithEmptySignatureIsRejected() => Assert.Null(jwt.Validate(B64("{\"alg\":\"none\",\"typ\":\"JWT\"}") + "." + B64(Payload(clock.Now)) + "."));

    // ---- signature
    [Fact] public void WrongSecretIsRejected() => Assert.Null(jwt.Validate(Good(secret: "another-secret-another-secret-0123456")));
    [Fact] public void AlteredSignatureIsRejected() {
        var p = Good().Split('.'); p[2] = (p[2][0] == 'A' ? "B" : "A") + p[2][1..]; Assert.Null(jwt.Validate(string.Join('.', p)));
    }
    [Fact] public void TruncatedSignatureIsRejected() { var t = Good(); Assert.Null(jwt.Validate(t[..^2])); }
    [Fact] public void PayloadAlteredWithOriginalSignatureIsRejected() {
        var original = Good().Split('.'); var forgedPayload = B64(Payload(clock.Now, sub: Guid.NewGuid().ToString(), role: "Admin").Replace("\"Admin\"", "\"Admin\" "));
        Assert.Null(jwt.Validate($"{original[0]}.{forgedPayload}.{original[2]}"));
    }
    [Fact] public void RoleEscalationWithOriginalSignatureIsRejected() {
        var op = Make(GoodHeader, Payload(clock.Now, role: "Operator")).Split('.');
        var admin = B64(Payload(clock.Now, role: "Admin")); Assert.Null(jwt.Validate($"{op[0]}.{admin}.{op[2]}"));
    }
    [Fact] public void HeaderAlteredWithOriginalSignatureIsRejected() {
        var p = Good().Split('.'); p[0] = B64("{\"alg\":\"HS256\",\"typ\":\"JWT\" }"); Assert.Null(jwt.Validate(string.Join('.', p)));
    }
    [Fact] public void EmptyKeyShorterThan32BytesNeverValidates() {
        var weak = new ManualJwt("short", clock); Assert.Null(weak.Validate(Make(GoodHeader, Payload(clock.Now), "short")));
    }

    // ---- claims
    [Fact] public void WrongIssuerIsRejected() => Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, iss: "evil"))));
    [Fact] public void WrongAudienceIsRejected() => Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, aud: "other"))));
    [Theory][InlineData("superadmin")][InlineData("Root")][InlineData("admin")][InlineData("")][InlineData("Admin,Operator")]
    public void InvalidRoleIsRejected(string role) => Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, role: role))));
    [Theory][InlineData("not-a-guid")][InlineData("")][InlineData("00000000-0000-0000-0000-000000000000")][InlineData("1")]
    public void InvalidSubjectIsRejected(string sub) => Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now, sub: sub))));
    [Theory][InlineData("sub")][InlineData("role")][InlineData("iss")][InlineData("aud")][InlineData("exp")][InlineData("nbf")][InlineData("iat")]
    public void MissingRequiredClaimIsRejected(string claim) {
        var doc = System.Text.Json.Nodes.JsonNode.Parse(Payload(clock.Now))!.AsObject(); doc.Remove(claim);
        Assert.Null(jwt.Validate(Make(GoodHeader, doc.ToJsonString())));
    }
    [Fact] public void DuplicateClaimsAreRejected() => Assert.Null(jwt.Validate(Good(p => p[..^1] + ",\"role\":\"Operator\"}")));
    [Fact] public void DuplicateSubjectIsRejected() => Assert.Null(jwt.Validate(Good(p => p[..^1] + $",\"sub\":\"{Guid.NewGuid()}\"}}")));
    [Fact] public void NumericClaimAsStringIsRejected() { var n = clock.Now.ToUnixTimeSeconds(); Assert.Null(jwt.Validate(Make(GoodHeader, Payload(clock.Now).Replace($"\"exp\":{n + 3600}", $"\"exp\":\"{n + 3600}\"")))); }
    [Fact] public void PayloadNotAnObjectIsRejected() => Assert.Null(jwt.Validate(Make(GoodHeader, "[1,2,3]")));

    // ---- structure / encoding
    [Theory][InlineData("")][InlineData("abc")][InlineData("a.b")][InlineData("a.b.c.d")][InlineData("..")][InlineData("abc.def.ghi")][InlineData("a.b.c.")]
    public void WrongSegmentCountOrGarbageIsRejected(string token) => Assert.Null(jwt.Validate(token));
    [Fact] public void StandardBase64WithPaddingIsRejected() {
        var h = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(GoodHeader)); var pl = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(Payload(clock.Now)));
        var input = h + "." + pl; Assert.Null(jwt.Validate(input + "." + Sign(input)));
    }
    [Fact] public void NonCanonicalTrailingBitsInSignatureAreRejected() {
        // SHA-256 MAC is 32 bytes -> 43 base64url chars; the last char carries 2 unused bits. Flip them, bytes stay identical but encoding is non-canonical.
        var p = Good().Split('.'); var sig = p[2]; const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        var idx = alphabet.IndexOf(sig[^1]); var alt = alphabet[idx ^ 1]; p[2] = sig[..^1] + alt;
        Assert.Null(jwt.Validate(string.Join('.', p)));
    }
    [Fact] public void WhitespaceInTokenIsRejected() => Assert.Null(jwt.Validate(" " + Good()));
    [Fact] public void TokenLongerThan4096IsRejected() {
        var padded = Payload(clock.Now).Replace("\"role\"", $"\"pad\":\"{new string('x', 4200)}\",\"role\""); var t = Make(GoodHeader, padded);
        Assert.True(t.Length > 4096); Assert.Null(jwt.Validate(t));
    }
    [Fact] public void ExtraUnknownClaimsAreIgnored() => Assert.NotNull(jwt.Validate(Good(p => p[..^1] + ",\"extra\":\"x\"}")));
}
