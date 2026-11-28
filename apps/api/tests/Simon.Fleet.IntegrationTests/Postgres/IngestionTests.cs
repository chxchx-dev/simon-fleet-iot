using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Xunit;
namespace Simon.Fleet.IntegrationTests.Postgres;
public class IngestionTests(PostgresFixture pg) : PostgresTestBase(pg) {
    private static JsonElement[] Items(JsonElement e) => e.EnumerateArray().ToArray();
    [Fact] public async Task ValidReadingIsPersistedAndSurvivesRestart() {
        var id = Guid.NewGuid(); var at = DateTimeOffset.UtcNow.AddMinutes(-1);
        var r = await Api.Post(ApiHost.Reading(id, at, 30));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var body = await r.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("accepted", body.GetProperty("status").GetString()); var vid = body.GetProperty("vehicleId").GetGuid();
        await Restart();
        using var admin = Api.Client(await Api.AdminToken());
        var hist = Items(await Api.Json(admin, $"/api/v1/vehicles/{vid}/telemetry"));
        var row = Assert.Single(hist);
        Assert.Equal(id, row.GetProperty("id").GetGuid()); Assert.Equal(30, row.GetProperty("fuelLiters").GetDouble());
        Assert.Equal(40, row.GetProperty("speedKmh").GetDouble()); Assert.Equal(75, row.GetProperty("temperatureCelsius").GetDouble());
        Assert.Equal(at.ToUnixTimeMilliseconds(), row.GetProperty("recordedAt").GetDateTimeOffset().ToUnixTimeMilliseconds());
        var snap = await Api.Json(admin, "/api/v1/fleet/snapshot"); // latest reading is part of the snapshot
        Assert.Equal(id, snap.GetProperty("vehicles").EnumerateArray().Single(v => v.GetProperty("id").GetGuid() == vid).GetProperty("latest").GetProperty("id").GetGuid());
    }
    [Fact] public async Task DuplicateEventDoesNotCreateARow() {
        var id = Guid.NewGuid(); var at = DateTimeOffset.UtcNow.AddMinutes(-1);
        var first = await (await Api.Post(ApiHost.Reading(id, at, 30))).Content.ReadFromJsonAsync<JsonElement>();
        var second = await Api.Post(ApiHost.Reading(id, at, 30));
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal("duplicate", (await second.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());
        Assert.Equal(1, await TelemetryRows(first.GetProperty("vehicleId").GetGuid()));
    }
    [Fact] public async Task InvalidPayloadIs400AndNothingIsStored() {
        var now = DateTimeOffset.UtcNow;
        Assert.Equal(HttpStatusCode.BadRequest, (await Api.Post(ApiHost.Reading(Guid.NewGuid(), now, 30, lat: 123))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Api.Post(ApiHost.Reading(Guid.NewGuid(), now, -1))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Api.Post(ApiHost.Reading(Guid.NewGuid(), now, 9999))).StatusCode); // exceeds 60 L tank
        Assert.Equal(HttpStatusCode.BadRequest, (await Api.Post(ApiHost.Reading(Guid.NewGuid(), now.AddHours(1), 30))).StatusCode); // future
        Assert.Equal(0, await Db(d => d.Telemetry.CountAsync()));
    }
    [Fact] public async Task MalformedJsonBodyIs400NotServerError() {
        using var c = Api.CreateClient();
        using var r = new HttpRequestMessage(HttpMethod.Post, "/api/v1/telemetry") { Content = new StringContent("{not json", System.Text.Encoding.UTF8, "application/json") };
        r.Headers.Add("X-Device-Key", ApiHost.DeviceKey);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.SendAsync(r)).StatusCode);
        using var login = new StringContent("{\"email\":", System.Text.Encoding.UTF8, "application/json");
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsync("/api/v1/auth/login", login)).StatusCode);
    }
    [Fact] public async Task UnknownDeviceIs404() =>
        Assert.Equal(HttpStatusCode.NotFound, (await Api.Post(ApiHost.Reading(Guid.NewGuid(), DateTimeOffset.UtcNow, 30, device: "DEV-NOPE"))).StatusCode);
    [Theory] [InlineData("wrong-device-key-0000")] [InlineData(null)]
    public async Task BadOrMissingDeviceKeyIs401(string? key) {
        Assert.Equal(HttpStatusCode.Unauthorized, (await Api.Post(ApiHost.Reading(Guid.NewGuid(), DateTimeOffset.UtcNow, 30), key)).StatusCode);
        Assert.Equal(0, await Db(d => d.Telemetry.CountAsync()));
    }
    [Fact] public async Task FuelDropCreatesAlertOfAbout40Minutes_RefuelResolvesIt_LateReadingKeepsHistoryOnly() {
        var now = DateTimeOffset.UtcNow; using var admin = Api.Client(await Api.AdminToken());
        await Api.Post(ApiHost.Reading(Guid.NewGuid(), now.AddMinutes(-10), 10));
        var r = await (await Api.Post(ApiHost.Reading(Guid.NewGuid(), now, 8))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("created", r.GetProperty("alert").GetString()); var vid = r.GetProperty("vehicleId").GetGuid();
        var alert = Assert.Single(Items(await Api.Json(admin, "/api/v1/alerts")));
        Assert.Equal(vid, alert.GetProperty("vehicleId").GetGuid()); Assert.InRange(alert.GetProperty("autonomyMinutes").GetDouble(), 39.5, 40.5);
        // Late reading (older than the newest stored one): stored for history, alert untouched even though 50 L would resolve it.
        var late = await (await Api.Post(ApiHost.Reading(Guid.NewGuid(), now.AddMinutes(-30), 50))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(late.GetProperty("late").GetBoolean()); Assert.Equal("none", late.GetProperty("alert").GetString());
        Assert.Equal(3, await TelemetryRows(vid));
        var still = Assert.Single(Items(await Api.Json(admin, "/api/v1/alerts")));
        Assert.Equal(alert.GetProperty("id").GetGuid(), still.GetProperty("id").GetGuid());
        Assert.Equal(alert.GetProperty("autonomyMinutes").GetDouble(), still.GetProperty("autonomyMinutes").GetDouble());
        // Refuel (+42 L): resolves the alert.
        var refuel = await (await Api.Post(ApiHost.Reading(Guid.NewGuid(), now.AddMinutes(1), 50))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("resolved", refuel.GetProperty("alert").GetString());
        Assert.Empty(Items(await Api.Json(admin, "/api/v1/alerts")));
        Assert.Equal(1, await Db(d => d.Alerts.CountAsync(a => a.ResolvedAt != null)));
    }
    [Fact] public async Task DuplicateEventSentConcurrentlyYieldsOneRow() {
        var id = Guid.NewGuid(); var at = DateTimeOffset.UtcNow.AddMinutes(-1);
        var responses = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => Api.Post(ApiHost.Reading(id, at, 30))));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var statuses = new List<string>(); foreach (var r in responses) statuses.Add((await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString()!);
        Assert.Equal(1, statuses.Count(s => s == "accepted")); Assert.Equal(19, statuses.Count(s => s == "duplicate"));
        Assert.Equal(1, await Db(d => d.Telemetry.CountAsync()));
    }
    [Fact] public async Task DistinctEventsSentConcurrentlyAreAllStoredWithoutErrors() {
        var now = DateTimeOffset.UtcNow;
        var responses = await Task.WhenAll(Enumerable.Range(0, 20).Select(i => Api.Post(ApiHost.Reading(Guid.NewGuid(), now.AddMinutes(-20 + i), 40 - i * 0.5))));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var vid = await Api.VehicleId();
        Assert.Equal(20, await TelemetryRows(vid));
        // Arrival order was arbitrary, yet at most one active alert may exist (partial unique index) and none are duplicated.
        Assert.True(await Db(d => d.Alerts.CountAsync(a => a.ResolvedAt == null)) <= 1);
    }
    [Fact] public async Task HistoryHonoursFromToLimitAndValidations() {
        var t0 = new DateTimeOffset(DateTimeOffset.UtcNow.UtcDateTime.Date, TimeSpan.Zero).AddHours(-3);
        for (int i = 0; i < 10; i++) Assert.Equal(HttpStatusCode.OK, (await Api.Post(ApiHost.Reading(Guid.NewGuid(), t0.AddMinutes(i * 10), 50 - i))).StatusCode);
        var vid = await Api.VehicleId(); using var c = Api.Client(await Api.AdminToken()); var url = $"/api/v1/vehicles/{vid}/telemetry";
        var all = Items(await Api.Json(c, url)); Assert.Equal(10, all.Length);
        Assert.Equal(all.Select(x => x.GetProperty("recordedAt").GetDateTimeOffset()).Order(), all.Select(x => x.GetProperty("recordedAt").GetDateTimeOffset()));
        var last3 = Items(await Api.Json(c, url + "?limit=3")); Assert.Equal(3, last3.Length); // the 3 most recent, chronological
        Assert.Equal(t0.AddMinutes(90), last3[^1].GetProperty("recordedAt").GetDateTimeOffset()); Assert.Equal(t0.AddMinutes(70), last3[0].GetProperty("recordedAt").GetDateTimeOffset());
        var from = Uri.EscapeDataString(t0.AddMinutes(20).ToString("o")); var to = Uri.EscapeDataString(t0.AddMinutes(50).ToString("o"));
        Assert.Equal(4, Items(await Api.Json(c, $"{url}?from={from}&to={to}")).Length); // inclusive bounds: 20,30,40,50
        Assert.Empty(Items(await Api.Json(c, $"{url}?from={Uri.EscapeDataString(t0.AddDays(2).ToString("o"))}")));
        foreach (var bad in new[] { "?limit=0", "?limit=501", "?limit=-1", $"?from={to}&to={from}", "?from=not-a-date" }) Assert.Equal(HttpStatusCode.BadRequest, (await c.GetAsync(url + bad)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"/api/v1/vehicles/{Guid.NewGuid()}/telemetry")).StatusCode);
        using var anon = Api.Client(); Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(url)).StatusCode);
        using var op = Api.Client(await Api.OperatorToken()); Assert.Equal(10, Items(await Api.Json(op, url)).Length); // operators may read history
    }
}
