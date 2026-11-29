using Simon.Fleet.Domain;
namespace Simon.Fleet.Application;
// Response DTOs: explicit units in names, never domain entities. Timestamps are UTC.
public record TelemetryDto(Guid Id, Guid VehicleId, DateTimeOffset RecordedAt, double Latitude, double Longitude, double SpeedKmh, double FuelLiters, double TemperatureCelsius);
public record VehicleDto(Guid Id, string Plate, string DeviceId, TelemetryDto? Latest);
public record AlertDto(Guid Id, Guid VehicleId, double AutonomyMinutes, DateTimeOffset CreatedAt, DateTimeOffset? ResolvedAt);
public record IncidentDto(Guid Id, Guid VehicleId, string Kind, DateTimeOffset CreatedAt, DateTimeOffset? ResolvedAt);
public record SnapshotDto(IReadOnlyList<VehicleDto> Vehicles, IReadOnlyList<AlertDto> Alerts, IReadOnlyList<IncidentDto> Incidents, DateTimeOffset ServerTime);
public static class DtoMapping {
    public static TelemetryDto ToDto(this TelemetryRecord t) => new(t.Id, t.VehicleId, t.RecordedAt, t.Latitude, t.Longitude, t.Speed, t.FuelLiters, t.Temperature);
    public static IncidentDto ToDto(this Incident i) => new(i.Id, i.VehicleId, i.Kind, i.CreatedAt, i.ResolvedAt);
    public static AlertDto ToDto(this FuelAlert a) => new(a.Id, a.VehicleId, a.AutonomyMinutes, a.CreatedAt, a.ResolvedAt);
}
