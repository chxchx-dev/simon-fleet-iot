using System.Net;
using System.Net.Http.Json;
using Xunit;
namespace Simon.Fleet.IntegrationTests.Postgres;
public class SimulationTests(PostgresFixture pg) : PostgresTestBase(pg) {
    private async Task<HttpClient> Super() => Api.Client(await Api.SuperAdminToken());
    private static Task<HttpResponseMessage> Sim(HttpClient c, Guid id, string action) => c.PostAsync($"/api/v1/sim/vehicles/{id}/{action}", null);

    [Fact] public async Task OnlySuperAdminMayUseTheSimulationRoutes() {
        var id = await Api.VehicleId();
        using var anon = Api.Client(); using var op = Api.Client(await Api.OperatorToken()); using var admin = Api.Client(await Api.AdminToken());
        Assert.Equal(HttpStatusCode.Unauthorized, (await Sim(anon, id, "accident")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Sim(op, id, "accident")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Sim(admin, id, "low-fuel")).StatusCode);
    }
    [Fact] public async Task LowFuelCreatesAnAlertVisibleToAdminsAndNeverToOperators() {
        var id = await Api.VehicleId(); using var s = await Super();
        Assert.Equal(HttpStatusCode.OK, (await Sim(s, id, "low-fuel")).StatusCode);
        using var admin = Api.Client(await Api.AdminToken()); using var op = Api.Client(await Api.OperatorToken());
        var a = await Api.Json(admin, "/api/v1/fleet/snapshot"); var o = await Api.Json(op, "/api/v1/fleet/snapshot");
        Assert.Equal(id, Assert.Single(a.GetProperty("alerts").EnumerateArray()).GetProperty("vehicleId").GetGuid());
        Assert.Equal(0, o.GetProperty("alerts").GetArrayLength());
        Assert.Equal(HttpStatusCode.OK, (await Sim(s, id, "refuel")).StatusCode);
        Assert.Equal(0, (await Api.Json(admin, "/api/v1/fleet/snapshot")).GetProperty("alerts").GetArrayLength());
    }
    [Fact] public async Task AccidentLifecycleIsAdminOnlyAndIdempotent() {
        var id = await Api.VehicleId(); using var s = await Super();
        Assert.Equal(HttpStatusCode.OK, (await Sim(s, id, "accident")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Sim(s, id, "accident")).StatusCode);
        using var admin = Api.Client(await Api.AdminToken()); using var op = Api.Client(await Api.OperatorToken()); using var super = await Super();
        foreach (var c in new[] { admin, super }) Assert.Equal(id, Assert.Single((await Api.Json(c, "/api/v1/fleet/snapshot")).GetProperty("incidents").EnumerateArray()).GetProperty("vehicleId").GetGuid());
        var opSnap = await Api.Json(op, "/api/v1/fleet/snapshot");
        Assert.Equal(0, opSnap.GetProperty("incidents").GetArrayLength()); Assert.DoesNotContain("DEMO", opSnap.GetRawText());
        Assert.Equal(HttpStatusCode.OK, (await Sim(s, id, "accident/clear")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Sim(s, id, "accident/clear")).StatusCode);
        Assert.Equal(0, (await Api.Json(admin, "/api/v1/fleet/snapshot")).GetProperty("incidents").GetArrayLength());
    }
    [Fact] public async Task SuperAdminSeesRealDeviceIdsAndAlertsLikeAnAdmin() {
        using var s = await Super();
        var snap = await Api.Json(s, "/api/v1/fleet/snapshot");
        Assert.All(snap.GetProperty("vehicles").EnumerateArray(), v => Assert.StartsWith("DEV-DEMO-", v.GetProperty("deviceId").GetString()));
        Assert.Equal(HttpStatusCode.OK, (await s.GetAsync("/api/v1/alerts")).StatusCode);
    }
    [Fact] public async Task InvalidAutonomyIs400AndUnknownVehicleIs404() {
        using var s = await Super();
        Assert.Equal(HttpStatusCode.BadRequest, (await s.PostAsync($"/api/v1/sim/vehicles/{await Api.VehicleId()}/low-fuel?autonomyMinutes=2", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Sim(s, Guid.NewGuid(), "accident")).StatusCode);
    }
    [Fact] public async Task SimulationRoutesDoNotExistWhenDisabled() {
        await using var off = new ApiHost(Connection, simulation: false);
        using var c = off.Client(await off.Login("super@demo.local", ApiHost.SuperAdminPassword));
        Assert.Equal(HttpStatusCode.NotFound, (await Sim(c, Guid.NewGuid(), "accident")).StatusCode);
    }
}
