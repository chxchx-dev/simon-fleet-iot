using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
/// <summary>EF/PostgreSQL adapter for the ingestion use case. Per-vehicle serialisation uses a transaction-scoped advisory lock, so it also holds across API instances.</summary>
public sealed class IngestionGateway(FleetDb db) : IIngestionGateway {
    public Task<Vehicle?> FindVehicleByDevice(string deviceId, CancellationToken ct) => db.Vehicles.AsNoTracking().SingleOrDefaultAsync(x => x.DeviceSerial == deviceId, ct);
    public async Task<T> InTransaction<T>(Guid vehicleId, Func<IIngestionTransaction, Task<T>> work, CancellationToken ct) {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock(hashtextextended({vehicleId.ToString()}, 0))", ct);
        var result = await work(new Session(db));
        await tx.CommitAsync(ct);
        return result;
    }
    private sealed class Session(FleetDb db) : IIngestionTransaction {
        public Task<bool> EventExists(Guid eventId, CancellationToken ct) => db.Telemetry.AnyAsync(x => x.Id == eventId, ct);
        public async Task<IReadOnlyList<TelemetryRecord>> LatestReadings(Guid vehicleId, int max, CancellationToken ct) =>
            await db.Telemetry.AsNoTracking().Where(x => x.VehicleId == vehicleId).OrderByDescending(x => x.RecordedAt).ThenByDescending(x => x.Id).Take(max).ToListAsync(ct);
        public Task<FuelAlert?> ActiveAlert(Guid vehicleId, CancellationToken ct) => db.Alerts.SingleOrDefaultAsync(x => x.VehicleId == vehicleId && x.ResolvedAt == null, ct);
        public Task<bool> HasActiveIncident(Guid vehicleId, CancellationToken ct) => db.Incidents.AnyAsync(x => x.VehicleId == vehicleId && x.ResolvedAt == null, ct);
        public void AddReading(TelemetryRecord reading) => db.Telemetry.Add(reading);
        public void AddAlert(FuelAlert alert) => db.Alerts.Add(alert);
        public Task Commit(CancellationToken ct) => db.SaveChangesAsync(ct);
    }
}
