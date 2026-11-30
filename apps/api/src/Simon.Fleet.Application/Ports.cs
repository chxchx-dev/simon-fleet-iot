using Simon.Fleet.Domain;
namespace Simon.Fleet.Application;
// Purpose-specific ports implemented by Infrastructure (no generic repository).
public interface IUserStore { Task<User?> FindUser(string email, CancellationToken ct); }
/// <summary>Read side: one query per use, no N+1.</summary>
public interface IFleetQueries {
    Task<IReadOnlyList<(Vehicle Vehicle, TelemetryRecord? Latest)>> VehiclesWithLatest(CancellationToken ct);
    Task<IReadOnlyList<FuelAlert>> ActiveAlerts(CancellationToken ct);
    Task<IReadOnlyList<Incident>> ActiveIncidents(CancellationToken ct);
    Task<bool> VehicleExists(Guid vehicleId, CancellationToken ct);
    /// <summary>Newest <paramref name="limit"/> readings in range, returned in chronological order.</summary>
    Task<IReadOnlyList<TelemetryRecord>> History(Guid vehicleId, DateTimeOffset? from, DateTimeOffset? to, int limit, CancellationToken ct);
}
/// <summary>Write side of incidents. Each call persists and returns whether state changed (false = already in that state).</summary>
public interface IIncidentStore {
    Task<bool> Open(Guid vehicleId, string kind, DateTimeOffset now, CancellationToken ct);
    Task<bool> Resolve(Guid vehicleId, string kind, DateTimeOffset now, CancellationToken ct);
}
/// <summary>Push tokens are installation-scoped and globally unique; registering again moves the installation to the current account.</summary>
public interface IPushSubscriptionStore {
    Task Register(Guid userId, string expoPushToken, DateTimeOffset now, CancellationToken ct);
    Task Revoke(string expoPushToken, CancellationToken ct);
    Task<IReadOnlyList<string>> AdminTokens(CancellationToken ct);
}
/// <summary>Provider adapter. A successful return means the provider accepted the request, not that a device received it.</summary>
public interface IPushNotificationSender {
    Task SendFleetAlert(IReadOnlyList<string> expoPushTokens, FleetPushAlert alert, CancellationToken ct);
}
public enum PushEventKind { LowFuel, Accident }
/// <summary>Admin-only push content: event type, vehicle plate and id. Never the device serial, coordinates or readings.</summary>
public sealed record FleetPushAlert(PushEventKind Kind, Guid VehicleId, string Plate);
/// <summary>Write side of ingestion. <see cref="InTransaction"/> serialises work per vehicle (lock + DB transaction).</summary>
public interface IIngestionGateway {
    Task<Vehicle?> FindVehicleByDevice(string deviceId, CancellationToken ct);
    Task<T> InTransaction<T>(Guid vehicleId, Func<IIngestionTransaction, Task<T>> work, CancellationToken ct);
}
public interface IIngestionTransaction {
    Task<bool> EventExists(Guid eventId, CancellationToken ct);
    /// <summary>Latest readings by RecordedAt, newest first.</summary>
    Task<IReadOnlyList<TelemetryRecord>> LatestReadings(Guid vehicleId, int max, CancellationToken ct);
    Task<FuelAlert?> ActiveAlert(Guid vehicleId, CancellationToken ct);
    /// <summary>True while an incident (e.g. an accident) is open: the vehicle is halted and its state must not move.</summary>
    Task<bool> HasActiveIncident(Guid vehicleId, CancellationToken ct);
    void AddReading(TelemetryRecord reading);
    void AddAlert(FuelAlert alert);
    /// <summary>Persists added/modified entities inside the open transaction; the transaction commits when <see cref="IIngestionGateway.InTransaction"/> returns, and only then may anything be published.</summary>
    Task Commit(CancellationToken ct);
}
