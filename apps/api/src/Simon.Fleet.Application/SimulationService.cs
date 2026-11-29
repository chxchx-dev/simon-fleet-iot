using Simon.Fleet.Domain;
namespace Simon.Fleet.Application;
public enum SimulationStatus { Done, UnknownVehicle, Invalid, NoChange }
/// <param name="Notify">Persisted state changed: the caller publishes the invalidation (never before this point).</param>
public sealed record SimulationResult(SimulationStatus Status, Guid? VehicleId = null, bool Notify = false, string? Detail = null);
/// <summary>
/// Test-only scenarios driven by the SuperAdmin panel. Every scenario goes through the real ingestion use case (same validation,
/// idempotency, prediction and alert lifecycle as a device), so what it produces is indistinguishable from device data.
/// </summary>
public sealed class SimulationService(IFleetQueries queries, TelemetryIngestionService ingestion, IIncidentStore incidents, TimeProvider clock) {
    public const int MinAutonomyMinutes = 5, MaxAutonomyMinutes = 55, DefaultAutonomyMinutes = 30, Steps = 5, StepSeconds = 10;
    public const double LowFuelLitres = 10, RefuelFraction = 0.9;
    private const double DefaultLat = 4.65, DefaultLon = -74.08;

    /// <summary>Fuel burns at a constant rate that gives roughly <paramref name="autonomyMinutes"/> of range: opens (or updates) the low-fuel alert.</summary>
    public async Task<SimulationResult> LowFuel(Guid vehicleId, int? autonomyMinutes, CancellationToken ct) {
        var minutes = autonomyMinutes ?? DefaultAutonomyMinutes;
        if (minutes < MinAutonomyMinutes || minutes > MaxAutonomyMinutes) return new(SimulationStatus.Invalid, Detail: $"autonomyMinutes must be between {MinAutonomyMinutes} and {MaxAutonomyMinutes}");
        var found = await Find(vehicleId, ct); if (found is null) return new(SimulationStatus.UnknownVehicle);
        var (vehicle, latest) = found.Value;
        var start = Math.Min(latest?.FuelLiters ?? LowFuelLitres, Math.Min(LowFuelLitres, vehicle.TankCapacity));
        var litresPerHour = start / (minutes / 60.0);
        return await Emit(vehicle, latest, Steps, i => start - litresPerHour * (i * StepSeconds / 3600.0), speed: null, ct);
    }

    /// <summary>Tank back to 90 %: a refuel resolves an active low-fuel alert.</summary>
    public async Task<SimulationResult> Refuel(Guid vehicleId, CancellationToken ct) {
        var found = await Find(vehicleId, ct); if (found is null) return new(SimulationStatus.UnknownVehicle);
        var (vehicle, latest) = found.Value;
        return await Emit(vehicle, latest, 1, _ => vehicle.TankCapacity * RefuelFraction, speed: null, ct);
    }

    /// <summary>The vehicle stops (0 km/h at its last position) and an accident incident is opened.</summary>
    public async Task<SimulationResult> Accident(Guid vehicleId, CancellationToken ct) {
        var found = await Find(vehicleId, ct); if (found is null) return new(SimulationStatus.UnknownVehicle);
        var (vehicle, latest) = found.Value;
        if (!await incidents.Open(vehicle.Id, IncidentKind.Accident, clock.GetUtcNow(), ct)) return new(SimulationStatus.NoChange, vehicle.Id, Detail: "accident-already-active");
        await Emit(vehicle, latest, 1, _ => latest?.FuelLiters ?? vehicle.TankCapacity * RefuelFraction, speed: 0, ct);
        return new(SimulationStatus.Done, vehicle.Id, Notify: true);
    }

    public async Task<SimulationResult> ClearAccident(Guid vehicleId, CancellationToken ct) {
        var found = await Find(vehicleId, ct); if (found is null) return new(SimulationStatus.UnknownVehicle);
        return await incidents.Resolve(vehicleId, IncidentKind.Accident, clock.GetUtcNow(), ct)
            ? new(SimulationStatus.Done, vehicleId, Notify: true)
            : new(SimulationStatus.NoChange, vehicleId, Detail: "no-active-accident");
    }

    private async Task<(Vehicle Vehicle, TelemetryRecord? Latest)?> Find(Guid vehicleId, CancellationToken ct) {
        var all = await queries.VehiclesWithLatest(ct);
        foreach (var x in all) if (x.Vehicle.Id == vehicleId) return x;
        return null;
    }

    private async Task<SimulationResult> Emit(Vehicle vehicle, TelemetryRecord? latest, int count, Func<int, double> fuelAt, double? speed, CancellationToken ct) {
        var now = clock.GetUtcNow();
        // Readings must be newer than the stored ones or ingestion treats them as late data and ignores them for state.
        var first = latest is not null && latest.RecordedAt >= now ? latest.RecordedAt.AddSeconds(1) : now;
        var changed = false;
        for (int i = 1; i <= count; i++) {
            var request = new IngestRequest(Guid.NewGuid(), vehicle.DeviceSerial, first.AddSeconds((i - 1) * StepSeconds),
                latest?.Latitude ?? DefaultLat, latest?.Longitude ?? DefaultLon, speed ?? latest?.Speed ?? 30,
                Math.Clamp(fuelAt(i), 0, vehicle.TankCapacity), latest?.Temperature ?? 85);
            var outcome = await ingestion.Ingest(request, ct);
            if (outcome.Status != IngestStatus.Accepted) return new(SimulationStatus.Invalid, vehicle.Id, Detail: outcome.Reason ?? outcome.Status.ToString());
            changed = true;
        }
        return new(SimulationStatus.Done, vehicle.Id, Notify: changed);
    }
}
