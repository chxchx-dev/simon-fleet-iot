using Simon.Fleet.Application;
using Simon.Fleet.Domain;
using Simon.Fleet.UnitTests.Support;
using Xunit;
namespace Simon.Fleet.UnitTests.Application;
public class FleetQueryServiceTests {
    private sealed class FakeQueries : IFleetQueries {
        public Vehicle V = new() { Id = Guid.NewGuid(), Plate = "SIM-001", DeviceSerial = "DEV-DEMO-0001", TankCapacity = 60 };
        public bool Exists = true; public int? LastLimit;
        public Task<IReadOnlyList<(Vehicle Vehicle, TelemetryRecord? Latest)>> VehiclesWithLatest(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<(Vehicle, TelemetryRecord?)>>([(V, new TelemetryRecord { Id = Guid.NewGuid(), VehicleId = V.Id, Speed = 42, FuelLiters = 9, Temperature = 80 })]);
        public Task<IReadOnlyList<FuelAlert>> ActiveAlerts(CancellationToken ct) => Task.FromResult<IReadOnlyList<FuelAlert>>([new FuelAlert { Id = Guid.NewGuid(), VehicleId = V.Id, AutonomyMinutes = 12 }]);
        public Task<IReadOnlyList<Incident>> ActiveIncidents(CancellationToken ct) => Task.FromResult<IReadOnlyList<Incident>>([new Incident { Id = Guid.NewGuid(), VehicleId = V.Id, Kind = IncidentKind.Accident }]);
        public Task<bool> VehicleExists(Guid id, CancellationToken ct) => Task.FromResult(Exists);
        public Task<IReadOnlyList<TelemetryRecord>> History(Guid id, DateTimeOffset? f, DateTimeOffset? t, int limit, CancellationToken ct) { LastLimit = limit; return Task.FromResult<IReadOnlyList<TelemetryRecord>>([]); }
    }
    private readonly FakeQueries q = new();
    private FleetQueryService Svc() => new(q, new TestClock());
    [Fact] public async Task AdminSeesRealDeviceIdAndAlerts() {
        var s = await Svc().Snapshot(true, default);
        Assert.Equal("DEV-DEMO-0001", s.Vehicles.Single().DeviceId); Assert.Single(s.Alerts); Assert.Single(s.Incidents);
    }
    [Fact] public async Task OperatorGetsMaskedDeviceIdAndNoAlerts() {
        var s = await Svc().Snapshot(false, default);
        Assert.Equal("DEV-****-0001", s.Vehicles.Single().DeviceId); Assert.Empty(s.Alerts); Assert.Empty(s.Incidents);
        Assert.DoesNotContain("DEMO", System.Text.Json.JsonSerializer.Serialize(s));
    }
    [Fact] public async Task SnapshotDtoCarriesUnits() {
        var l = (await Svc().Snapshot(true, default)).Vehicles.Single().Latest!; Assert.Equal(42, l.SpeedKmh); Assert.Equal(9, l.FuelLiters); Assert.Equal(80, l.TemperatureCelsius);
    }
    [Theory][InlineData(0)][InlineData(-5)][InlineData(501)]
    public async Task HistoryLimitOutOfRangeIsInvalid(int limit) => Assert.Equal(QueryStatus.Invalid, (await Svc().History(q.V.Id, null, null, limit, default)).Status);
    [Fact] public async Task HistoryFromAfterToIsInvalid() { var n = DateTimeOffset.UtcNow; Assert.Equal(QueryStatus.Invalid, (await Svc().History(q.V.Id, n, n.AddHours(-1), null, default)).Status); }
    [Fact] public async Task HistoryDefaultsToLimit200AndAcceptsMax() {
        Assert.Equal(QueryStatus.Ok, (await Svc().History(q.V.Id, null, null, null, default)).Status); Assert.Equal(200, q.LastLimit);
        Assert.Equal(QueryStatus.Ok, (await Svc().History(q.V.Id, null, null, 500, default)).Status); Assert.Equal(500, q.LastLimit);
    }
    [Fact] public async Task HistoryOfUnknownVehicleIsNotFound() { q.Exists = false; Assert.Equal(QueryStatus.NotFound, (await Svc().History(Guid.NewGuid(), null, null, null, default)).Status); }
}
