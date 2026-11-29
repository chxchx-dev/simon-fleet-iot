using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;
namespace Simon.Fleet.IntegrationTests.Postgres;
/// <summary>The real API (Development + demo seed + EF migrations) over a given PostgreSQL database. Create a second instance on the same connection string to simulate a restart.</summary>
public sealed class ApiHost : WebApplicationFactory<Program> {
    public const string AdminPassword = "Admin-it-1!", OperatorPassword = "Operator-it-1!", SuperAdminPassword = "Super-it-1!", DeviceKey = "integration-test-device-key", Serial = "DEV-DEMO-0001";
    private readonly string connection; private readonly bool simulation;
    public ApiHost(string connection, bool simulation = true) { this.connection = connection; this.simulation = simulation; }
    protected override void ConfigureWebHost(IWebHostBuilder builder) {
        builder.UseEnvironment("Development");
        builder.UseSetting("Security:JwtSecret", "integration-test-secret-integration-test");
        builder.UseSetting("Security:DeviceKey", DeviceKey);
        builder.UseSetting("ConnectionStrings:Fleet", connection);
        builder.UseSetting("Demo:Enabled", "true");
        builder.UseSetting("Demo:AdminPassword", AdminPassword);
        builder.UseSetting("Demo:OperatorPassword", OperatorPassword);
        builder.UseSetting("Demo:SuperAdminPassword", SuperAdminPassword);
        builder.UseSetting("Simulation:Enabled", simulation ? "true" : "false");
        builder.UseSetting("RateLimit:LoginPerMinute", "10000");
    }
    public async Task<string> Login(string email, string password) {
        using var c = CreateClient();
        var r = await c.PostAsJsonAsync("/api/v1/auth/login", new { email, password }); r.EnsureSuccessStatusCode();
        return (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
    }
    public Task<string> AdminToken() => Login("admin@demo.local", AdminPassword);
    public Task<string> SuperAdminToken() => Login("super@demo.local", SuperAdminPassword);
    public Task<string> OperatorToken() => Login("operator@demo.local", OperatorPassword);
    public HttpClient Client(string? token = null) { var c = CreateClient(); if (token is not null) c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token); return c; }
    public static object Reading(Guid eventId, DateTimeOffset at, double fuel, string device = Serial, double lat = 10.98) =>
        new { eventId, deviceId = device, recordedAt = at, latitude = lat, longitude = -74.8, speed = 40.0, fuelLiters = fuel, temperature = 75.0 };
    public async Task<HttpResponseMessage> Post(object reading, string? key = DeviceKey) {
        using var c = CreateClient();
        using var r = new HttpRequestMessage(HttpMethod.Post, "/api/v1/telemetry") { Content = JsonContent.Create(reading) };
        if (key is not null) r.Headers.Add("X-Device-Key", key);
        return await c.SendAsync(r);
    }
    public async Task<JsonElement> Json(HttpClient c, string url, HttpStatusCode expected = HttpStatusCode.OK) {
        var r = await c.GetAsync(url); Assert.Equal(expected, r.StatusCode); return await r.Content.ReadFromJsonAsync<JsonElement>();
    }
    /// <summary>Vehicle id (public GUID) of the demo device, read as admin.</summary>
    public async Task<Guid> VehicleId(string serial = Serial) {
        using var c = Client(await AdminToken());
        var snap = await Json(c, "/api/v1/fleet/snapshot");
        return snap.GetProperty("vehicles").EnumerateArray().First(v => v.GetProperty("deviceId").GetString() == serial).GetProperty("id").GetGuid();
    }
}
