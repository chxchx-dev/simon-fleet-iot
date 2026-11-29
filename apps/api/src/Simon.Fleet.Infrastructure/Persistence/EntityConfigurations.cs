using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
// Units: speed km/h, fuel litres, temperature Celsius, autonomy minutes; all timestamps UTC (timestamptz).
internal sealed class VehicleConfiguration : IEntityTypeConfiguration<Vehicle> {
    public void Configure(EntityTypeBuilder<Vehicle> b) {
        b.ToTable("Vehicles", t => {
            t.HasCheckConstraint("CK_Vehicles_TankCapacity", "\"TankCapacity\" > 0");
        });
        b.HasKey(x => x.Id);
        b.Property(x => x.Plate).IsRequired().HasMaxLength(16);
        b.Property(x => x.DeviceSerial).IsRequired().HasMaxLength(64);
        b.Property(x => x.TankCapacity).IsRequired();
        b.HasIndex(x => x.DeviceSerial).IsUnique();
        b.HasIndex(x => x.Plate).IsUnique();
    }
}
internal sealed class TelemetryRecordConfiguration : IEntityTypeConfiguration<TelemetryRecord> {
    public void Configure(EntityTypeBuilder<TelemetryRecord> b) {
        b.ToTable("Telemetry", t => {
            t.HasCheckConstraint("CK_Telemetry_Latitude", "\"Latitude\" BETWEEN -90 AND 90");
            t.HasCheckConstraint("CK_Telemetry_Longitude", "\"Longitude\" BETWEEN -180 AND 180");
            t.HasCheckConstraint("CK_Telemetry_Speed", "\"Speed\" >= 0");
            t.HasCheckConstraint("CK_Telemetry_FuelLiters", "\"FuelLiters\" >= 0");
        });
        b.HasKey(x => x.Id); // event id supplied by the device = idempotency key
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Property(x => x.RecordedAt).IsRequired().HasColumnType("timestamp with time zone");
        b.Property(x => x.Latitude).IsRequired();
        b.Property(x => x.Longitude).IsRequired();
        b.Property(x => x.Speed).IsRequired();
        b.Property(x => x.FuelLiters).IsRequired();
        b.Property(x => x.Temperature).IsRequired();
        b.HasOne<Vehicle>().WithMany().HasForeignKey(x => x.VehicleId).OnDelete(DeleteBehavior.Cascade);
        b.HasIndex(x => new { x.VehicleId, x.RecordedAt });
    }
}
internal sealed class FuelAlertConfiguration : IEntityTypeConfiguration<FuelAlert> {
    public void Configure(EntityTypeBuilder<FuelAlert> b) {
        b.ToTable("Alerts", t => {
            t.HasCheckConstraint("CK_Alerts_AutonomyMinutes", "\"AutonomyMinutes\" >= 0");
            t.HasCheckConstraint("CK_Alerts_Resolution", "\"ResolvedAt\" IS NULL OR \"ResolvedAt\" >= \"CreatedAt\"");
        });
        b.HasKey(x => x.Id);
        b.Property(x => x.AutonomyMinutes).IsRequired();
        b.Property(x => x.CreatedAt).IsRequired().HasColumnType("timestamp with time zone");
        b.Property(x => x.ResolvedAt).HasColumnType("timestamp with time zone");
        b.HasOne<Vehicle>().WithMany().HasForeignKey(x => x.VehicleId).OnDelete(DeleteBehavior.Cascade);
        // At most one active alert per vehicle.
        b.HasIndex(x => x.VehicleId).IsUnique().HasFilter("\"ResolvedAt\" IS NULL");
    }
}
internal sealed class IncidentConfiguration : IEntityTypeConfiguration<Incident> {
    public void Configure(EntityTypeBuilder<Incident> b) {
        b.ToTable("Incidents", t => {
            t.HasCheckConstraint("CK_Incidents_Kind", "\"Kind\" IN ('Accident')");
            t.HasCheckConstraint("CK_Incidents_Resolution", "\"ResolvedAt\" IS NULL OR \"ResolvedAt\" >= \"CreatedAt\"");
        });
        b.HasKey(x => x.Id);
        b.Property(x => x.Kind).IsRequired().HasMaxLength(16);
        b.Property(x => x.CreatedAt).IsRequired().HasColumnType("timestamp with time zone");
        b.Property(x => x.ResolvedAt).HasColumnType("timestamp with time zone");
        b.HasOne<Vehicle>().WithMany().HasForeignKey(x => x.VehicleId).OnDelete(DeleteBehavior.Cascade);
        b.HasIndex(x => new { x.VehicleId, x.Kind }).IsUnique().HasFilter("\"ResolvedAt\" IS NULL");
    }
}
internal sealed class UserConfiguration : IEntityTypeConfiguration<User> {
    public void Configure(EntityTypeBuilder<User> b) {
        b.ToTable("Users", t => {
            t.HasCheckConstraint("CK_Users_Role", "\"Role\" IN ('Admin','Operator','SuperAdmin')");
            t.HasCheckConstraint("CK_Users_EmailLower", "\"Email\" = lower(\"Email\")");
        });
        b.HasKey(x => x.Id);
        b.Property(x => x.Email).IsRequired().HasMaxLength(254);
        b.Property(x => x.PasswordHash).IsRequired().HasMaxLength(256);
        b.Property(x => x.Role).IsRequired().HasMaxLength(16);
        b.HasIndex(x => x.Email).IsUnique();
    }
}
internal sealed class PushSubscriptionConfiguration : IEntityTypeConfiguration<PushSubscription> {
    public void Configure(EntityTypeBuilder<PushSubscription> b) {
        b.ToTable("PushSubscriptions");
        b.HasKey(x => x.Id);
        b.Property(x => x.ExpoPushToken).IsRequired().HasMaxLength(512);
        b.Property(x => x.RegisteredAt).IsRequired().HasColumnType("timestamp with time zone");
        b.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        b.HasIndex(x => x.ExpoPushToken).IsUnique();
        b.HasIndex(x => x.UserId);
    }
}
