using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.UnitTests.Support;
/// <summary>In-memory double for the ingestion ports (no EF). Mirrors the contract: Commit makes staged writes visible.</summary>
public sealed class InMemoryIngestionGateway : IIngestionGateway {
    public List<Vehicle> Vehicles { get; } = [];
    public List<TelemetryRecord> Readings { get; } = [];
    public List<FuelAlert> Alerts { get; } = [];
    public int Transactions { get; private set; }
    /// <summary>Stands in for the incident table: true while the vehicle has an open incident.</summary>
    public Func<Guid, bool> IncidentActive { get; set; } = _ => false;
    public Task<Vehicle?> FindVehicleByDevice(string deviceId, CancellationToken ct) => Task.FromResult(Vehicles.SingleOrDefault(v => v.DeviceSerial == deviceId));
    public async Task<T> InTransaction<T>(Guid vehicleId, Func<IIngestionTransaction, Task<T>> work, CancellationToken ct) { Transactions++; return await work(new Tx(this)); }
    private sealed class Tx(InMemoryIngestionGateway g) : IIngestionTransaction {
        private readonly List<TelemetryRecord> stagedReadings = []; private readonly List<FuelAlert> stagedAlerts = [];
        public Task<bool> EventExists(Guid eventId, CancellationToken ct) => Task.FromResult(g.Readings.Any(r => r.Id == eventId));
        public Task<IReadOnlyList<TelemetryRecord>> LatestReadings(Guid vehicleId, int max, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<TelemetryRecord>>(g.Readings.Where(r => r.VehicleId == vehicleId).OrderByDescending(r => r.RecordedAt).Take(max).ToList());
        public Task<FuelAlert?> ActiveAlert(Guid vehicleId, CancellationToken ct) => Task.FromResult(g.Alerts.SingleOrDefault(a => a.VehicleId == vehicleId && a.ResolvedAt is null));
        public Task<bool> HasActiveIncident(Guid vehicleId, CancellationToken ct) => Task.FromResult(g.IncidentActive(vehicleId));
        public void AddReading(TelemetryRecord reading) => stagedReadings.Add(reading);
        public void AddAlert(FuelAlert alert) => stagedAlerts.Add(alert);
        public Task Commit(CancellationToken ct) { g.Readings.AddRange(stagedReadings); g.Alerts.AddRange(stagedAlerts); stagedReadings.Clear(); stagedAlerts.Clear(); return Task.CompletedTask; }
    }
}
