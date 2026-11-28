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
