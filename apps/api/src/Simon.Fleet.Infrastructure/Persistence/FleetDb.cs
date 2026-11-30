using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
public sealed class FleetDb(DbContextOptions<FleetDb> options) : DbContext(options) {
    public DbSet<Vehicle> Vehicles => Set<Vehicle>();
    public DbSet<TelemetryRecord> Telemetry => Set<TelemetryRecord>();
    public DbSet<FuelAlert> Alerts => Set<FuelAlert>();
    public DbSet<Incident> Incidents => Set<Incident>();
    public DbSet<User> Users => Set<User>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    protected override void OnModelCreating(ModelBuilder b) => b.ApplyConfigurationsFromAssembly(typeof(FleetDb).Assembly);
}
