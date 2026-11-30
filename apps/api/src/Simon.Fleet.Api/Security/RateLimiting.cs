using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;
namespace Simon.Fleet.Api;
public static class RateLimiting {
    public const string LoginPolicy = "login";
    /// <summary>Fixed window per client IP for /auth/login (default 5 per minute, config RateLimit:LoginPerMinute). Rejections return 429.
    /// Behind a reverse proxy the remote IP must be restored with forwarded headers, otherwise all clients share one bucket.</summary>
    public static IServiceCollection AddLoginRateLimiting(this IServiceCollection services, IConfiguration config) {
        var permits = config.GetValue<int?>("RateLimit:LoginPerMinute") ?? 5;
        return services.AddRateLimiter(o => {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.AddPolicy(LoginPolicy, http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
        });
    }
}
