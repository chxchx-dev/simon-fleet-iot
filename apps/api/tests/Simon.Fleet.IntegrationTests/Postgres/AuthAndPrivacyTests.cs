using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace Simon.Fleet.IntegrationTests.Postgres;
public class AuthAndPrivacyTests(PostgresFixture pg) : PostgresTestBase(pg) {
    [Fact] public async Task HealthIsOkWithDatabase() {
        using var c = Api.Client();
        Assert.Equal("ok", (await Api.Json(c, "/health")).GetProperty("status").GetString());
    }
    [Fact] public async Task MigrationsAndSeedAreApplied() {
        var vehicles = await Db(d => d.Vehicles.CountAsync());
        Assert.Equal(8, vehicles);
        var applied = await Db(d => Task.FromResult(d.Database.GetAppliedMigrations().ToList()));
        Assert.Contains(applied, m => m.EndsWith("InitialCreate"));
    }
    [Theory] [InlineData("admin@demo.local", ApiHost.AdminPassword, "Admin")] [InlineData("operator@demo.local", ApiHost.OperatorPassword, "Operator")]
    public async Task LoginSucceedsWithRole(string email, string password, string role) {
        using var c = Api.Client();
        var r = await c.PostAsJsonAsync("/api/v1/auth/login", new { email, password });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var body = await r.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal(role, body.GetProperty("role").GetString()); Assert.False(string.IsNullOrEmpty(body.GetProperty("token").GetString()));
    }
    [Theory] [InlineData("admin@demo.local", "wrong")] [InlineData("nobody@demo.local", ApiHost.AdminPassword)]
    public async Task LoginWithBadCredentialsIs401(string email, string password) {
        using var c = Api.Client();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsJsonAsync("/api/v1/auth/login", new { email, password })).StatusCode);
    }
    [Fact] public async Task SnapshotRequiresAuthentication() {
        using var c = Api.Client();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/v1/fleet/snapshot")).StatusCode);
    }
    [Fact] public async Task OperatorSnapshotMasksDeviceIdAndHidesAlerts_AdminSeesBoth() {
        var now = DateTimeOffset.UtcNow;
        await Api.Post(ApiHost.Reading(Guid.NewGuid(), now.AddMinutes(-10), 10)); await Api.Post(ApiHost.Reading(Guid.NewGuid(), now, 8)); // creates an active alert
        using var op = Api.Client(await Api.OperatorToken()); using var admin = Api.Client(await Api.AdminToken());
        var o = await Api.Json(op, "/api/v1/fleet/snapshot"); var a = await Api.Json(admin, "/api/v1/fleet/snapshot");
        Assert.Equal(8, o.GetProperty("vehicles").GetArrayLength());
        Assert.All(o.GetProperty("vehicles").EnumerateArray(), v => { Assert.StartsWith("DEV-****-", v.GetProperty("deviceId").GetString()); Assert.DoesNotContain("DEMO", v.GetRawText()); });
        Assert.Equal(0, o.GetProperty("alerts").GetArrayLength());
        Assert.Contains(a.GetProperty("vehicles").EnumerateArray(), v => v.GetProperty("deviceId").GetString() == ApiHost.Serial);
        Assert.Equal(1, a.GetProperty("alerts").GetArrayLength());
        Assert.Equal(0, (await Api.Json(op, "/api/v1/fleet/snapshot")).GetProperty("alerts").GetArrayLength());
    }
    [Fact] public async Task AlertsEndpointIs401Anonymous_403Operator_200Admin() {
        using var anon = Api.Client(); using var op = Api.Client(await Api.OperatorToken()); using var admin = Api.Client(await Api.AdminToken());
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/v1/alerts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await op.GetAsync("/api/v1/alerts")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/v1/alerts")).StatusCode);
    }
}
