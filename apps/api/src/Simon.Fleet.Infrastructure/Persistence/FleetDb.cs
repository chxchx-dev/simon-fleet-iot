using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
public sealed class FleetDb(DbContextOptions<FleetDb> options) : DbContext(options) {
    public DbSet<Vehicle> Vehicles => Set<Vehicle>();
    public DbSet<TelemetryRecord> Telemetry => Set<TelemetryRecord>();
    public DbSet<FuelAlert> Alerts => Set<FuelAlert>();
    public DbSet<User> Users => Set<User>();
    protected override void OnModelCreating(ModelBuilder b) {
        b.Entity<Vehicle>().HasIndex(x => x.DeviceSerial).IsUnique();
        b.Entity<User>().HasIndex(x => x.Email).IsUnique();
        b.Entity<TelemetryRecord>().HasIndex(x => new { x.VehicleId, x.RecordedAt });
        b.Entity<TelemetryRecord>().HasOne<Vehicle>().WithMany().HasForeignKey(x => x.VehicleId);
        b.Entity<FuelAlert>().HasOne<Vehicle>().WithMany().HasForeignKey(x => x.VehicleId);
        b.Entity<FuelAlert>().HasIndex(x => x.VehicleId).IsUnique().HasFilter("\"ResolvedAt\" IS NULL");
    }
}
