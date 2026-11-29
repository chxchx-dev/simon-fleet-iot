using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
public sealed class IncidentStore(FleetDb db) : IIncidentStore {
    public async Task<bool> Open(Guid vehicleId, string kind, DateTimeOffset now, CancellationToken ct) {
        if (await db.Incidents.AnyAsync(x => x.VehicleId == vehicleId && x.Kind == kind && x.ResolvedAt == null, ct)) return false;
        db.Incidents.Add(new Incident { Id = Guid.NewGuid(), VehicleId = vehicleId, Kind = kind, CreatedAt = now });
        try { await db.SaveChangesAsync(ct); return true; }
        catch (DbUpdateException) { return false; } // lost a race against the unique active-incident index
    }
    public async Task<bool> Resolve(Guid vehicleId, string kind, DateTimeOffset now, CancellationToken ct) {
        var active = await db.Incidents.SingleOrDefaultAsync(x => x.VehicleId == vehicleId && x.Kind == kind && x.ResolvedAt == null, ct);
        if (active is null) return false;
        active.ResolvedAt = now < active.CreatedAt ? active.CreatedAt : now;
        await db.SaveChangesAsync(ct); return true;
    }
}
