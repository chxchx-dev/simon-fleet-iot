using Simon.Fleet.Domain;
namespace Simon.Fleet.Application;
public record IngestRequest(Guid EventId, string DeviceId, DateTimeOffset RecordedAt, double Latitude, double Longitude, double Speed, double FuelLiters, double Temperature);
public record LoginRequest(string Email, string Password);
public record Session(string Token, string UserId, string Role);
public record VehicleView(Guid Id, string Plate, string DeviceId, TelemetryRecord? Latest);
public record Snapshot(IReadOnlyList<VehicleView> Vehicles, IReadOnlyList<FuelAlert> Alerts, DateTimeOffset ServerTime);
public record IngestResult(string Status, Guid? VehicleId = null, bool AlertChanged = false);
public interface IFleetStore {
    Task<User?> FindUser(string email, CancellationToken ct);
    Task<Snapshot> Snapshot(bool admin, CancellationToken ct);
    Task<IReadOnlyList<TelemetryRecord>> History(Guid vehicleId, CancellationToken ct);
    Task<IngestResult> Ingest(IngestRequest request, CancellationToken ct);
}
public static class Privacy {
    public static string Mask(string serial) => serial.Length > 4 ? "DEV-****-" + serial[^4..] : "DEV-****";
}
public static class TelemetryValidation {
    public static bool Valid(IngestRequest r, DateTimeOffset now) => r.EventId != Guid.Empty && !string.IsNullOrWhiteSpace(r.DeviceId)
        && r.RecordedAt != default && r.RecordedAt <= now.AddMinutes(5)
        && double.IsFinite(r.Latitude) && r.Latitude is >= -90 and <= 90
        && double.IsFinite(r.Longitude) && r.Longitude is >= -180 and <= 180
        && double.IsFinite(r.Speed) && r.Speed is >= 0 and <= 300
        && double.IsFinite(r.FuelLiters) && r.FuelLiters >= 0
        && double.IsFinite(r.Temperature) && r.Temperature is >= -80 and <= 200;
}
