using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
public sealed class FleetQueries(FleetDb db) : IFleetQueries, IUserStore {
    public Task<User?> FindUser(string email, CancellationToken ct) => db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Email == email.ToLowerInvariant(), ct);
    public async Task<IReadOnlyList<(Vehicle Vehicle, TelemetryRecord? Latest)>> VehiclesWithLatest(CancellationToken ct) {
        // Single round trip: latest reading per vehicle via correlated subquery (uses the (VehicleId, RecordedAt) index).
        var rows = await db.Vehicles.AsNoTracking().OrderBy(v => v.Plate)
            .Select(v => new { Vehicle = v, Latest = db.Telemetry.Where(t => t.VehicleId == v.Id).OrderByDescending(t => t.RecordedAt).ThenByDescending(t => t.Id).FirstOrDefault() })
            .ToListAsync(ct);
        return rows.Select(x => (x.Vehicle, x.Latest)).ToList();
    }
    public async Task<IReadOnlyList<FuelAlert>> ActiveAlerts(CancellationToken ct) => await db.Alerts.AsNoTracking().Where(x => x.ResolvedAt == null).OrderByDescending(x => x.CreatedAt).ToListAsync(ct);
    public async Task<IReadOnlyList<Incident>> ActiveIncidents(CancellationToken ct) => await db.Incidents.AsNoTracking().Where(x => x.ResolvedAt == null).OrderByDescending(x => x.CreatedAt).ToListAsync(ct);
    public Task<bool> VehicleExists(Guid vehicleId, CancellationToken ct) => db.Vehicles.AnyAsync(x => x.Id == vehicleId, ct);
    public async Task<IReadOnlyList<TelemetryRecord>> History(Guid vehicleId, DateTimeOffset? from, DateTimeOffset? to, int limit, CancellationToken ct) {
        var q = db.Telemetry.AsNoTracking().Where(x => x.VehicleId == vehicleId);
        if (from is { } f) q = q.Where(x => x.RecordedAt >= f);
        if (to is { } t) q = q.Where(x => x.RecordedAt <= t);
        var rows = await q.OrderByDescending(x => x.RecordedAt).ThenByDescending(x => x.Id).Take(limit).ToListAsync(ct);
        rows.Reverse(); return rows;
    }
}
