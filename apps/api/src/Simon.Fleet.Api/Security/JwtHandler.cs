using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Simon.Fleet.Infrastructure;
using System.Text.Encodings.Web;
namespace Simon.Fleet.Api;
public sealed class JwtHandler(IOptionsMonitor<AuthenticationSchemeOptions> options,ILoggerFactory logger,UrlEncoder encoder,ManualJwt jwt):AuthenticationHandler<AuthenticationSchemeOptions>(options,logger,encoder) {
    protected override Task<AuthenticateResult> HandleAuthenticateAsync() {
        var header=Request.Headers.Authorization.ToString();
        string? token=header.StartsWith("Bearer ",StringComparison.OrdinalIgnoreCase)?header[7..]:null;
        if(token is null && Request.Path.StartsWithSegments("/hubs/fleet")) token=Request.Query["access_token"].FirstOrDefault();
        if(string.IsNullOrWhiteSpace(token)) return Task.FromResult(AuthenticateResult.NoResult());
        var principal=jwt.Validate(token);
        if(principal is null) return Task.FromResult(AuthenticateResult.Fail("Invalid token"));
        // Set ticket expiration for SignalR CloseOnAuthenticationExpiration.
        var payload=token.Split('.')[1].Replace('-','+').Replace('_','/');
        using var json=System.Text.Json.JsonDocument.Parse(Convert.FromBase64String(payload+new string('=',(4-payload.Length%4)%4)));
        var props=new AuthenticationProperties {ExpiresUtc=DateTimeOffset.FromUnixTimeSeconds(json.RootElement.GetProperty("exp").GetInt64())};
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal,props,Scheme.Name)));
    }
}
