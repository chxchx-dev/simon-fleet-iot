using Microsoft.AspNetCore.Mvc.Testing;
using System.Net;
using System.Net.Http.Json;
using Xunit;
namespace Simon.Fleet.IntegrationTests;
/// <summary>No database needed: malformed login bodies return 400 before touching the store, but still consume the rate-limit window.</summary>
public class RateLimitTests : IClassFixture<WebApplicationFactory<Program>> {
    private readonly WebApplicationFactory<Program> factory;
    public RateLimitTests(WebApplicationFactory<Program> f) => factory = f.WithWebHostBuilder(b => {
        b.UseSetting("Security:JwtSecret", "integration-test-secret-integration-test");
        b.UseSetting("Security:DeviceKey", "integration-test-device-key");
        b.UseSetting("ConnectionStrings:Fleet", "Host=127.0.0.1;Port=1;Database=none;Username=x;Password=x");
        b.UseSetting("RateLimit:LoginPerMinute", "3");
    });
    [Fact] public async Task LoginIsLimitedPerIpAndReturns429() {
        using var client = factory.CreateClient();
        var statuses = new List<HttpStatusCode>();
        for (int i = 0; i < 5; i++) statuses.Add((await client.PostAsJsonAsync("/api/v1/auth/login", new { email = "", password = "" })).StatusCode);
        Assert.Equal([HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.TooManyRequests, HttpStatusCode.TooManyRequests], statuses);
    }
    [Fact] public async Task OtherEndpointsAreNotLimitedByLoginPolicy() {
        using var client = factory.CreateClient();
        for (int i = 0; i < 6; i++) Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
    }
}
