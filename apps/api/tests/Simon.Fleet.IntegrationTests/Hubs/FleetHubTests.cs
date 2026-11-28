using Microsoft.AspNetCore.SignalR.Client;
using Simon.Fleet.IntegrationTests.Support;
using System.Net;
using System.Text.Json;
using Xunit;
namespace Simon.Fleet.IntegrationTests.Hubs;
/// <summary>SignalR contract: authentication, role-scoped groups, invalidation-only payloads, token hygiene. No database (in-memory ingestion port).</summary>
public class FleetHubTests {
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);
    private sealed class Listener {
        public List<JsonElement> Telemetry { get; } = []; public List<JsonElement> Alerts { get; } = [];
        public List<int> ReadingsPersistedAtNotification { get; } = [];
        public SemaphoreSlim TelemetrySignal { get; } = new(0); public SemaphoreSlim AlertSignal { get; } = new(0);
    }
    private static Listener Listen(HubConnection c, HubTestFactory f) {
        var l = new Listener();
        c.On<JsonElement>("TelemetryUpdated", p => { lock (l) { l.Telemetry.Add(p.Clone()); l.ReadingsPersistedAtNotification.Add(f.Gateway.ReadingCount); } l.TelemetrySignal.Release(); });
        c.On<JsonElement>("AlertsChanged", p => { lock (l) l.Alerts.Add(p.Clone()); l.AlertSignal.Release(); });
        return l;
    }
    private static async Task<HttpStatusCode?> StartExpectingFailure(HubConnection c) {
        var ex = await Assert.ThrowsAnyAsync<HttpRequestException>(() => c.StartAsync());
        return ex.StatusCode;
    }
    private static async Task<(DateTimeOffset, DateTimeOffset)> TriggerLowFuelAlert(HubTestFactory f) {
        var now = DateTimeOffset.UtcNow;
        Assert.Equal(HttpStatusCode.OK, (await f.PostTelemetry(10, now.AddMinutes(-10))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.PostTelemetry(8, now)).StatusCode); // 0.2 L/min -> 40 min autonomy -> alert created
        return (now.AddMinutes(-10), now);
    }

    [Fact] public async Task ConnectionWithoutTokenIsRejectedWith401() {
        await using var f = new HubTestFactory(); await using var c = f.Connect(null);
        Assert.Equal(HttpStatusCode.Unauthorized, await StartExpectingFailure(c));
    }
    [Theory] [InlineData("garbage")] [InlineData("a.b.c")]
    public async Task MalformedTokenIsRejectedWith401(string token) {
        await using var f = new HubTestFactory(); await using var c = f.Connect(token);
        Assert.Equal(HttpStatusCode.Unauthorized, await StartExpectingFailure(c));
    }
    [Fact] public async Task TamperedSignatureIsRejectedWith401() {
        await using var f = new HubTestFactory(); var t = f.Token("Admin");
        await using var c = f.Connect(t[..^2] + (t[^2] == 'A' ? "B" : "A") + t[^1]);
        Assert.Equal(HttpStatusCode.Unauthorized, await StartExpectingFailure(c));
    }
    [Fact] public async Task ExpiredTokenIsRejectedWith401() {
        await using var f = new HubTestFactory(); await using var c = f.Connect(f.Token("Admin", new OffsetClock(TimeSpan.FromHours(-2))));
        Assert.Equal(HttpStatusCode.Unauthorized, await StartExpectingFailure(c));
    }
    [Fact] public async Task OperatorConnectsAndDoesNotReceiveAlertsChanged() {
        await using var f = new HubTestFactory();
        await using var op = f.Connect(f.Token("Operator")); await using var admin = f.Connect(f.Token("Admin"));
        var lo = Listen(op, f); var la = Listen(admin, f);
        await op.StartAsync(); await admin.StartAsync();
        await TriggerLowFuelAlert(f);
        Assert.True(await la.AlertSignal.WaitAsync(Wait), "admin must receive AlertsChanged");
        Assert.True(await lo.TelemetrySignal.WaitAsync(Wait)); Assert.True(await lo.TelemetrySignal.WaitAsync(Wait));
        await Task.Delay(300); // AlertsChanged is sent right after TelemetryUpdated; give a misrouted event time to arrive
        Assert.Empty(lo.Alerts);
        Assert.Equal(2, lo.Telemetry.Count);
        Assert.Single(la.Alerts);
    }
    [Fact] public async Task PayloadsContainOnlyThePublicVehicleId() {
        await using var f = new HubTestFactory(); await using var admin = f.Connect(f.Token("Admin")); var l = Listen(admin, f);
        await admin.StartAsync(); await TriggerLowFuelAlert(f);
        Assert.True(await l.AlertSignal.WaitAsync(Wait)); Assert.True(await l.TelemetrySignal.WaitAsync(Wait)); Assert.True(await l.TelemetrySignal.WaitAsync(Wait));
        foreach (var p in l.Telemetry.Concat(l.Alerts)) {
            Assert.Equal(["vehicleId"], p.EnumerateObject().Select(x => x.Name).ToArray());
            Assert.Equal(f.Gateway.Vehicle.Id, p.GetProperty("vehicleId").GetGuid());
            Assert.DoesNotContain(f.Gateway.Vehicle.DeviceSerial, p.GetRawText());
        }
    }
    [Fact] public async Task NotificationIsSentOnlyAfterPersistence() {
        await using var f = new HubTestFactory(); await using var op = f.Connect(f.Token("Operator")); var l = Listen(op, f);
        await op.StartAsync(); await f.PostTelemetry(30, DateTimeOffset.UtcNow);
        Assert.True(await l.TelemetrySignal.WaitAsync(Wait));
        Assert.Equal(1, l.ReadingsPersistedAtNotification[0]);
    }
    [Fact] public async Task DuplicateAndRejectedIngestionsPublishNothing() {
        await using var f = new HubTestFactory(); await using var op = f.Connect(f.Token("Operator")); var l = Listen(op, f);
        await op.StartAsync(); var id = Guid.NewGuid(); var at = DateTimeOffset.UtcNow;
        await f.PostTelemetry(30, at, id); await f.PostTelemetry(30, at, id); // second is a duplicate
        await f.PostTelemetry(9999, at.AddMinutes(1)); // exceeds tank capacity -> 400
        Assert.True(await l.TelemetrySignal.WaitAsync(Wait)); await Task.Delay(300);
        Assert.Single(l.Telemetry);
    }
    [Fact] public async Task RealtimeFailureDoesNotBreakIngestionAndIsLogged() {
        await using var f = new HubTestFactory { FailingHub = true };
        var response = await f.PostTelemetry(30, DateTimeOffset.UtcNow);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(1, f.Gateway.ReadingCount); // persisted despite the publish failure
        Assert.Contains(f.Logs.Entries, e => e.Contains("realtime delivery failed"));
    }
    [Fact] public async Task ConnectionIsClosedWhenTheTokenExpires() {
        // Token minted with a clock 3597 s in the past expires ~3 s from now in real time; the API validates with the same offset clock.
        var skew = new OffsetClock(TimeSpan.FromSeconds(-3597));
        await using var f = new HubTestFactory { JwtClock = skew }; await using var c = f.Connect(f.Token("Admin", skew));
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously); c.Closed += _ => { closed.TrySetResult(); return Task.CompletedTask; };
        await c.StartAsync(); Assert.Equal(HubConnectionState.Connected, c.State);
        Assert.Same(closed.Task, await Task.WhenAny(closed.Task, Task.Delay(TimeSpan.FromSeconds(20))));
        Assert.Equal(HubConnectionState.Disconnected, c.State);
    }
    [Fact] public async Task AccessTokenInQueryIsNeverLogged() {
        await using var f = new HubTestFactory(); var token = f.Token("Admin");
        await using var c = f.Connect(token); await c.StartAsync(); await f.PostTelemetry(30, DateTimeOffset.UtcNow);
        await using var bad = f.Connect("not-a-valid-token-xyz"); await StartExpectingFailure(bad);
        await c.StopAsync();
        Assert.NotEmpty(f.Logs.Entries);
        Assert.DoesNotContain(f.Logs.Entries, e => e.Contains(token) || e.Contains("access_token") || e.Contains("not-a-valid-token-xyz") || e.Contains(token.Split('.')[2]));
    }
    [Fact] public async Task CorsPreflightAllowsOnlyTheConfiguredOrigin() {
        await using var f = new HubTestFactory(); using var client = f.CreateClient();
        HttpRequestMessage Preflight(string origin) { var r = new HttpRequestMessage(HttpMethod.Options, "/hubs/fleet/negotiate?negotiateVersion=1"); r.Headers.Add("Origin", origin); r.Headers.Add("Access-Control-Request-Method", "POST"); r.Headers.Add("Access-Control-Request-Headers", "authorization,x-signalr-user-agent"); return r; }
        var ok = await client.SendAsync(Preflight("http://localhost:3000"));
        Assert.Equal("http://localhost:3000", Assert.Single(ok.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.Equal("true", Assert.Single(ok.Headers.GetValues("Access-Control-Allow-Credentials")));
        var evil = await client.SendAsync(Preflight("https://evil.example"));
        Assert.False(evil.Headers.Contains("Access-Control-Allow-Origin"));
    }
}
