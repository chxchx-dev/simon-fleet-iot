using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;
/// <summary>Applies EF migrations and inserts idempotent demo data. Only invoked in Development with Demo:Enabled.</summary>
public static class DemoSeeder {
    public const int VehicleCount = 8;
    public static async Task MigrateAndSeed(FleetDb db, string adminPassword, string operatorPassword, string? superAdminPassword = null, CancellationToken ct = default) {
        await db.Database.MigrateAsync(ct);
        await EnsureUser(db, "admin@demo.local", "Admin", adminPassword, ct);
        await EnsureUser(db, "operator@demo.local", "Operator", operatorPassword, ct);
        if (!string.IsNullOrEmpty(superAdminPassword)) await EnsureUser(db, "super@demo.local", Roles.SuperAdmin, superAdminPassword, ct); // optional: only when a password is configured
        for (int i = 1; i <= VehicleCount; i++) {
            var serial = $"DEV-DEMO-{i:0000}";
            if (!await db.Vehicles.AnyAsync(x => x.DeviceSerial == serial, ct))
                db.Vehicles.Add(new Vehicle { Id = Guid.NewGuid(), Plate = $"SIM-{i:000}", DeviceSerial = serial, TankCapacity = 60 });
        }
        await db.SaveChangesAsync(ct);
    }
    private static async Task EnsureUser(FleetDb db, string email, string role, string password, CancellationToken ct) {
        if (await db.Users.AnyAsync(x => x.Email == email, ct)) return; // never overwrite existing credentials
        db.Users.Add(new User { Id = Guid.NewGuid(), Email = email, Role = role, PasswordHash = PasswordHasher.Hash(password) });
    }
}
