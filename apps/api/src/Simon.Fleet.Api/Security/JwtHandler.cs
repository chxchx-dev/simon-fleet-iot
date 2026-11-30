using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Simon.Fleet.Infrastructure;
using System.Text.Encodings.Web;
namespace Simon.Fleet.Api;
public sealed class JwtHandler(IOptionsMonitor<AuthenticationSchemeOptions> options,ILoggerFactory logger,UrlEncoder encoder,ManualJwt jwt):AuthenticationHandler<AuthenticationSchemeOptions>(options,logger,encoder) {
    protected override Task<AuthenticateResult> HandleAuthenticateAsync() {
        var header=Request.Headers.Authorization.ToString();
        string? token=header.StartsWith("Bearer ",StringComparison.OrdinalIgnoreCase)?header[7..]:null;
        // Browsers cannot set headers on WebSockets: the hub accepts access_token in the query string (documented risk in DESIGN.md).
        if(token is null && Request.Path.StartsWithSegments(FleetHub.Path)) token=Request.Query["access_token"].FirstOrDefault();
        if(string.IsNullOrWhiteSpace(token)) return Task.FromResult(AuthenticateResult.NoResult());
        var result=jwt.Validate(token);
        if(result is null) return Task.FromResult(AuthenticateResult.Fail("Invalid token"));
        // Ticket expiry drives SignalR CloseOnAuthenticationExpiration.
        var props=new AuthenticationProperties {ExpiresUtc=result.ExpiresAt};
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(result.Principal,props,Scheme.Name)));
    }
}
