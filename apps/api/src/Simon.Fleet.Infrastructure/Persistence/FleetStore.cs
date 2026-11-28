using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
public sealed class FleetStore(FleetDb db, IFuelPrediction predictor, TimeProvider clock) : IFleetStore {
    // Single API instance in the starter. Replace with per-vehicle DB locking before scale-out.
    private static readonly SemaphoreSlim Gate = new(1);
    public Task<User?> FindUser(string email, CancellationToken ct) => db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Email == email.ToLowerInvariant(), ct);
    public async Task<Snapshot> Snapshot(bool admin, CancellationToken ct) {
        var vehicles = await db.Vehicles.AsNoTracking().OrderBy(x => x.Plate).ToListAsync(ct);
        var result = new List<VehicleView>();
        foreach (var v in vehicles) {
            var latest = await db.Telemetry.AsNoTracking().Where(x => x.VehicleId == v.Id).OrderByDescending(x => x.RecordedAt).ThenByDescending(x => x.Id).FirstOrDefaultAsync(ct);
            result.Add(new(v.Id, v.Plate, admin ? v.DeviceSerial : Privacy.Mask(v.DeviceSerial), latest));
        }
        var alerts = admin ? await db.Alerts.AsNoTracking().Where(x => x.ResolvedAt == null).OrderByDescending(x => x.CreatedAt).ToListAsync(ct) : new List<FuelAlert>();
        return new(result, alerts, clock.GetUtcNow());
    }
    public async Task<IReadOnlyList<TelemetryRecord>> History(Guid vehicleId, CancellationToken ct) {
        var rows = await db.Telemetry.AsNoTracking().Where(x => x.VehicleId == vehicleId).OrderByDescending(x => x.RecordedAt).Take(200).ToListAsync(ct);
        rows.Reverse(); return rows;
    }
    public async Task<IngestResult> Ingest(IngestRequest r, CancellationToken ct) {
        if (!TelemetryValidation.Valid(r, clock.GetUtcNow())) return new("invalid");
        await Gate.WaitAsync(ct);
        try {
            if (await db.Telemetry.AnyAsync(x => x.Id == r.EventId, ct)) return new("duplicate");
            var v = await db.Vehicles.SingleOrDefaultAsync(x => x.DeviceSerial == r.DeviceId, ct);
            if (v is null) return new("unknown-device");
            if (r.FuelLiters > v.TankCapacity) return new("invalid");
            var previous = await db.Telemetry.Where(x => x.VehicleId == v.Id).OrderByDescending(x => x.RecordedAt).FirstOrDefaultAsync(ct);
            var current = new TelemetryRecord { Id=r.EventId, VehicleId=v.Id, RecordedAt=r.RecordedAt.ToUniversalTime(), Latitude=r.Latitude, Longitude=r.Longitude, Speed=r.Speed, FuelLiters=r.FuelLiters, Temperature=r.Temperature };
            db.Telemetry.Add(current);
            bool changed = false;
            if (previous is null || current.RecordedAt > previous.RecordedAt) {
                var minutes = predictor.Estimate(previous, current);
                var alert = await db.Alerts.SingleOrDefaultAsync(x => x.VehicleId == v.Id && x.ResolvedAt == null, ct);
                if (FuelPrediction.ShouldAlert(minutes) && minutes is double value) {
                    if (alert is null) { db.Alerts.Add(new() { Id=Guid.NewGuid(), VehicleId=v.Id, AutonomyMinutes=value, CreatedAt=clock.GetUtcNow() }); changed=true; }
                    else alert.AutonomyMinutes=value;
                } else if (alert is not null && (minutes >= 65 || (previous is not null && current.FuelLiters > previous.FuelLiters + 1))) {
                    alert.ResolvedAt=clock.GetUtcNow(); changed=true;
                }
            }
            await db.SaveChangesAsync(ct);
            return new("accepted", v.Id, changed);
        } finally { Gate.Release(); }
    }
}
