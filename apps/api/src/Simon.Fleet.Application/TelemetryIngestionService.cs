using Simon.Fleet.Domain;
namespace Simon.Fleet.Application;
public enum IngestStatus { Accepted, Duplicate, Invalid, UnknownDevice, Halted }
public enum AlertChange { None, Created, Updated, Resolved }
/// <param name="Late">Reading older than (or equal to) the newest stored one: persisted for history, state untouched.</param>
public sealed record IngestOutcome(IngestStatus Status, Guid? VehicleId = null, AlertChange Alert = AlertChange.None, bool Late = false, string? Reason = null, string? Plate = null);
/// <summary>Ingestion use case: validate, deduplicate, persist, predict autonomy and apply the alert lifecycle.</summary>
public sealed class TelemetryIngestionService(IIngestionGateway gateway, IFuelPrediction prediction, TimeProvider clock) {
    public async Task<IngestOutcome> Ingest(IngestRequest r, CancellationToken ct) {
        var now = clock.GetUtcNow();
        if (!TelemetryValidation.Valid(r, now)) return new(IngestStatus.Invalid, Reason: "invalid-payload");
        var vehicle = await gateway.FindVehicleByDevice(r.DeviceId, ct);
        if (vehicle is null) return new(IngestStatus.UnknownDevice);
        if (r.FuelLiters > vehicle.TankCapacity) return new(IngestStatus.Invalid, vehicle.Id, Reason: "fuel-exceeds-tank-capacity");
        return await gateway.InTransaction(vehicle.Id, async tx => {
            if (await tx.EventExists(r.EventId, ct)) return new IngestOutcome(IngestStatus.Duplicate, vehicle.Id);
            // An open incident halts the vehicle: nothing is persisted until an admin resolves it, so position and speed stay frozen.
            if (await tx.HasActiveIncident(vehicle.Id, ct)) return new IngestOutcome(IngestStatus.Halted, vehicle.Id, Reason: "vehicle-halted");
            var recent = await tx.LatestReadings(vehicle.Id, FuelPrediction.MaxSamples, ct);
            var current = new TelemetryRecord { Id = r.EventId, VehicleId = vehicle.Id, RecordedAt = r.RecordedAt.ToUniversalTime(), Latitude = r.Latitude, Longitude = r.Longitude, Speed = r.Speed, FuelLiters = r.FuelLiters, Temperature = r.Temperature };
            tx.AddReading(current);
            var newest = recent.Count > 0 ? recent[0] : null;
            if (newest is not null && current.RecordedAt <= newest.RecordedAt) { // late data never moves state backwards
                await tx.Commit(ct);
                return new IngestOutcome(IngestStatus.Accepted, vehicle.Id, Late: true);
            }
            var window = recent.Reverse().Append(current).ToList();
            var minutes = prediction.Estimate(window);
            var refueled = newest is not null && current.FuelLiters > newest.FuelLiters + FuelPrediction.RefuelLiters;
            var active = await tx.ActiveAlert(vehicle.Id, ct);
            var change = AlertChange.None;
            switch (AlertPolicy.Decide(active is not null, minutes, refueled)) {
                case AlertAction.Create:
                    tx.AddAlert(new FuelAlert { Id = Guid.NewGuid(), VehicleId = vehicle.Id, AutonomyMinutes = minutes!.Value, CreatedAt = now });
                    change = AlertChange.Created; break;
                case AlertAction.Update:
                    active!.AutonomyMinutes = minutes!.Value; change = AlertChange.Updated; break;
                case AlertAction.Resolve:
                    active!.ResolvedAt = now < active.CreatedAt ? active.CreatedAt : now; change = AlertChange.Resolved; break;
            }
            await tx.Commit(ct);
            return new IngestOutcome(IngestStatus.Accepted, vehicle.Id, change, Plate: vehicle.Plate);
        }, ct);
    }
}
