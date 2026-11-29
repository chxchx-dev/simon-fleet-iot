using Simon.Fleet.Application;
using Simon.Fleet.Domain;
using Simon.Fleet.UnitTests.Support;
using Xunit;
namespace Simon.Fleet.UnitTests.Application;
public class SimulationServiceTests {
    private sealed class Queries(InMemoryIngestionGateway gw) : IFleetQueries {
        public Task<IReadOnlyList<(Vehicle Vehicle, TelemetryRecord? Latest)>> VehiclesWithLatest(CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<(Vehicle, TelemetryRecord?)>>(gw.Vehicles.Select(v => (v, gw.Readings.Where(r => r.VehicleId == v.Id).OrderByDescending(r => r.RecordedAt).FirstOrDefault())).ToList());
        public Task<IReadOnlyList<FuelAlert>> ActiveAlerts(CancellationToken ct) => Task.FromResult<IReadOnlyList<FuelAlert>>([]);
        public Task<IReadOnlyList<Incident>> ActiveIncidents(CancellationToken ct) => Task.FromResult<IReadOnlyList<Incident>>([]);
        public Task<bool> VehicleExists(Guid id, CancellationToken ct) => Task.FromResult(true);
        public Task<IReadOnlyList<TelemetryRecord>> History(Guid id, DateTimeOffset? f, DateTimeOffset? t, int limit, CancellationToken ct) => Task.FromResult<IReadOnlyList<TelemetryRecord>>([]);
    }
    private sealed class Incidents : IIncidentStore {
        public List<Incident> Items { get; } = [];
        public Task<bool> Open(Guid vehicleId, string kind, DateTimeOffset now, CancellationToken ct) {
            if (Items.Any(i => i.VehicleId == vehicleId && i.Kind == kind && i.ResolvedAt is null)) return Task.FromResult(false);
            Items.Add(new Incident { Id = Guid.NewGuid(), VehicleId = vehicleId, Kind = kind, CreatedAt = now }); return Task.FromResult(true);
        }
        public Task<bool> Resolve(Guid vehicleId, string kind, DateTimeOffset now, CancellationToken ct) {
            var a = Items.SingleOrDefault(i => i.VehicleId == vehicleId && i.Kind == kind && i.ResolvedAt is null); if (a is null) return Task.FromResult(false);
            a.ResolvedAt = now; return Task.FromResult(true);
        }
    }
    private readonly TestClock clock = new(); private readonly InMemoryIngestionGateway gw = new(); private readonly Incidents inc = new();
    private readonly Vehicle v = new() { Id = Guid.NewGuid(), Plate = "S-1", DeviceSerial = "DEV-S-0001", TankCapacity = 60 };
    private readonly SimulationService sut;
    public SimulationServiceTests() { gw.Vehicles.Add(v); gw.IncidentActive = id => inc.Items.Any(i => i.VehicleId == id && i.ResolvedAt is null); sut = new(new Queries(gw), new TelemetryIngestionService(gw, new FuelPrediction(), clock), inc, clock); }
    private void Seed(double fuel, double minutesAgo = 1) => gw.Readings.Add(new TelemetryRecord { Id = Guid.NewGuid(), VehicleId = v.Id, RecordedAt = clock.Now.AddMinutes(-minutesAgo), Latitude = 4.7, Longitude = -74.1, Speed = 55, FuelLiters = fuel, Temperature = 90 });

    [Fact] public async Task LowFuelOpensAnAlertBelowTheThreshold() {
        Seed(40);
        var r = await sut.LowFuel(v.Id, 30, default);
        Assert.Equal(SimulationStatus.Done, r.Status); Assert.True(r.Notify); Assert.True(r.AlertCreated);
        var alert = Assert.Single(gw.Alerts); Assert.Null(alert.ResolvedAt); Assert.InRange(alert.AutonomyMinutes, 0, FuelPrediction.AlertBelowMinutes);
        Assert.Equal(1 + SimulationService.Steps, gw.Readings.Count);
    }
    [Fact] public async Task LowFuelWorksWithoutPreviousReadings() {
        Assert.Equal(SimulationStatus.Done, (await sut.LowFuel(v.Id, null, default)).Status); Assert.Single(gw.Alerts);
    }
    [Theory][InlineData(4)][InlineData(56)][InlineData(0)]
    public async Task LowFuelRejectsAutonomyOutOfRange(int minutes) { Assert.Equal(SimulationStatus.Invalid, (await sut.LowFuel(v.Id, minutes, default)).Status); Assert.Empty(gw.Readings); }
    [Fact] public async Task SetFuelStoresTheExactLevelAndOpensTheAlert() {
        Seed(40); clock.Advance(TimeSpan.FromMinutes(1));
        var r = await sut.SetFuel(v.Id, 3, default);
        Assert.Equal(SimulationStatus.Done, r.Status); Assert.True(r.Notify);
        Assert.Equal(3, gw.Readings.OrderByDescending(x => x.RecordedAt).First().FuelLiters);
        Assert.Single(gw.Alerts);
    }
    [Theory][InlineData(-1)][InlineData(100000)][InlineData(double.NaN)]
    public async Task SetFuelRejectsLitersOutOfRange(double liters) { Assert.Equal(SimulationStatus.Invalid, (await sut.SetFuel(v.Id, liters, default)).Status); Assert.Empty(gw.Readings); }
    [Fact] public async Task RefuelResolvesTheActiveAlert() {
        Seed(40); await sut.LowFuel(v.Id, 30, default); clock.Advance(TimeSpan.FromMinutes(1));
        var r = await sut.Refuel(v.Id, default);
        Assert.Equal(SimulationStatus.Done, r.Status); Assert.NotNull(Assert.Single(gw.Alerts).ResolvedAt);
        Assert.Equal(54, gw.Readings.OrderByDescending(x => x.RecordedAt).First().FuelLiters);
    }
    [Fact] public async Task AccidentStopsTheVehicleAndOpensAnIncident() {
        Seed(30);
        var r = await sut.Accident(v.Id, default);
        Assert.Equal(SimulationStatus.Done, r.Status); Assert.True(r.Notify); Assert.True(r.AlertCreated);
        Assert.Equal(0, gw.Readings.OrderByDescending(x => x.RecordedAt).First().Speed); Assert.Single(inc.Items);
    }
    [Fact] public async Task SecondAccidentWhileActiveChangesNothing() {
        Seed(30); await sut.Accident(v.Id, default); var count = gw.Readings.Count;
        var r = await sut.Accident(v.Id, default);
        Assert.Equal(SimulationStatus.NoChange, r.Status); Assert.False(r.Notify); Assert.Equal(count, gw.Readings.Count); Assert.Single(inc.Items);
    }
    [Fact] public async Task HaltedVehicleIgnoresTelemetryUntilTheAccidentIsCleared() {
        Seed(30); await sut.Accident(v.Id, default); var count = gw.Readings.Count; clock.Advance(TimeSpan.FromMinutes(1));
        var ingestion = new TelemetryIngestionService(gw, new FuelPrediction(), clock);
        var req = new IngestRequest(Guid.NewGuid(), v.DeviceSerial, clock.Now, 4.8, -74.2, 60, 29, 90);
        var blocked = await ingestion.Ingest(req, default);
        Assert.Equal(IngestStatus.Halted, blocked.Status); Assert.Equal(count, gw.Readings.Count);
        await sut.ClearAccident(v.Id, default);
        Assert.Equal(IngestStatus.Accepted, (await ingestion.Ingest(req, default)).Status); Assert.Equal(count + 1, gw.Readings.Count);
    }
    [Fact] public async Task ClearAccidentResolvesItOnlyOnce() {
        Seed(30); await sut.Accident(v.Id, default);
        Assert.Equal(SimulationStatus.Done, (await sut.ClearAccident(v.Id, default)).Status); Assert.NotNull(inc.Items.Single().ResolvedAt);
        Assert.Equal(SimulationStatus.NoChange, (await sut.ClearAccident(v.Id, default)).Status);
    }
    [Fact] public async Task UnknownVehicleIsReportedForEveryScenario() {
        var id = Guid.NewGuid();
        Assert.Equal(SimulationStatus.UnknownVehicle, (await sut.LowFuel(id, null, default)).Status);
        Assert.Equal(SimulationStatus.UnknownVehicle, (await sut.Refuel(id, default)).Status);
        Assert.Equal(SimulationStatus.UnknownVehicle, (await sut.Accident(id, default)).Status);
        Assert.Equal(SimulationStatus.UnknownVehicle, (await sut.ClearAccident(id, default)).Status);
    }
}
