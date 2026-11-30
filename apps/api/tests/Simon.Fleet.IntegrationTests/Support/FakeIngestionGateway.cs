using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.IntegrationTests.Support;
/// <summary>In-memory ingestion port so SignalR tests need no database. Writes become visible only on Commit, like the real transaction.</summary>
public sealed class FakeIngestionGateway : IIngestionGateway {
    private readonly object gate = new();
    public Vehicle Vehicle { get; } = new() { Id = Guid.NewGuid(), Plate = "SIM-TEST", DeviceSerial = "DEV-SECRET-SERIAL-9999", TankCapacity = 60 };
    public List<TelemetryRecord> Readings { get; } = [];
    public List<FuelAlert> Alerts { get; } = [];
    public int ReadingCount { get { lock (gate) return Readings.Count; } }
    public Task<Vehicle?> FindVehicleByDevice(string deviceId, CancellationToken ct) => Task.FromResult<Vehicle?>(deviceId == Vehicle.DeviceSerial ? Vehicle : null);
    public async Task<T> InTransaction<T>(Guid vehicleId, Func<IIngestionTransaction, Task<T>> work, CancellationToken ct) => await work(new Tx(this));
    private sealed class Tx(FakeIngestionGateway g) : IIngestionTransaction {
        private readonly List<TelemetryRecord> readings = []; private readonly List<FuelAlert> alerts = [];
        public Task<bool> EventExists(Guid eventId, CancellationToken ct) { lock (g.gate) return Task.FromResult(g.Readings.Any(r => r.Id == eventId)); }
        public Task<IReadOnlyList<TelemetryRecord>> LatestReadings(Guid vehicleId, int max, CancellationToken ct) { lock (g.gate) return Task.FromResult<IReadOnlyList<TelemetryRecord>>(g.Readings.OrderByDescending(r => r.RecordedAt).Take(max).ToList()); }
        public Task<FuelAlert?> ActiveAlert(Guid vehicleId, CancellationToken ct) { lock (g.gate) return Task.FromResult(g.Alerts.SingleOrDefault(a => a.ResolvedAt is null)); }
        public Task<bool> HasActiveIncident(Guid vehicleId, CancellationToken ct) => Task.FromResult(false);
        public void AddReading(TelemetryRecord reading) => readings.Add(reading);
        public void AddAlert(FuelAlert alert) => alerts.Add(alert);
        public Task Commit(CancellationToken ct) { lock (g.gate) { g.Readings.AddRange(readings); g.Alerts.AddRange(alerts); } return Task.CompletedTask; }
    }
}
