namespace Simon.Fleet.Domain;
public sealed class Vehicle {
    public Guid Id { get; set; }
    public string Plate { get; set; } = "";
    public string DeviceSerial { get; set; } = "";
    public double TankCapacity { get; set; }
}
public sealed class TelemetryRecord {
    public Guid Id { get; set; }
    public Guid VehicleId { get; set; }
    public DateTimeOffset RecordedAt { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public double Speed { get; set; }
    public double FuelLiters { get; set; }
    public double Temperature { get; set; }
}
public sealed class FuelAlert {
    public Guid Id { get; set; }
    public Guid VehicleId { get; set; }
    public double AutonomyMinutes { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
}
public sealed class User {
    public Guid Id { get; set; }
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string Role { get; set; } = "Operator";
}
/// <summary>One Expo installation token, owned by at most one account at a time.</summary>
public sealed class PushSubscription {
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string ExpoPushToken { get; set; } = "";
    public DateTimeOffset RegisteredAt { get; set; }
}
/// <summary>Non-fuel event on a vehicle (currently only accidents). Admin-only data, like fuel alerts. At most one active incident per vehicle and kind.</summary>
public sealed class Incident {
    public Guid Id { get; set; }
    public Guid VehicleId { get; set; }
    public string Kind { get; set; } = IncidentKind.Accident;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
}
public static class IncidentKind { public const string Accident = "Accident"; }
/// <summary>Role names. SuperAdmin = Admin privileges plus the simulation panel (only exists when Simulation:Enabled).</summary>
public static class Roles {
    public const string Admin = "Admin", Operator = "Operator", SuperAdmin = "SuperAdmin";
    public static bool CanSeeAlerts(string? role) => role is Admin or SuperAdmin;
}
