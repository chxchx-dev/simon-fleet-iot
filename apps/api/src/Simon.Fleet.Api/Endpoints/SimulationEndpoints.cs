using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Api;
/// <summary>Test-only routes. Registered solely when Simulation:Enabled is true and restricted to the SuperAdmin role; production has no such routes (404).</summary>
public static class SimulationEndpoints {
    public static void MapSimulationApi(this WebApplication app) {
        var sim = app.MapGroup("/api/v1/sim").RequireAuthorization(p => p.RequireRole(Roles.SuperAdmin));
        sim.MapPost("/vehicles/{id:guid}/low-fuel", (Guid id, int? autonomyMinutes, SimulationService svc, FleetNotifier notifier, CancellationToken ct) => Run(() => svc.LowFuel(id, autonomyMinutes, ct), notifier));
        sim.MapPost("/vehicles/{id:guid}/set-fuel", (Guid id, double? liters, SimulationService svc, FleetNotifier notifier, CancellationToken ct) => Run(() => svc.SetFuel(id, liters, ct), notifier));
        sim.MapPost("/vehicles/{id:guid}/refuel", (Guid id, SimulationService svc, FleetNotifier notifier, CancellationToken ct) => Run(() => svc.Refuel(id, ct), notifier));
        sim.MapPost("/vehicles/{id:guid}/accident", (Guid id, SimulationService svc, FleetNotifier notifier, CancellationToken ct) => Run(() => svc.Accident(id, ct), notifier));
        sim.MapPost("/vehicles/{id:guid}/accident/clear", (Guid id, SimulationService svc, FleetNotifier notifier, CancellationToken ct) => Run(() => svc.ClearAccident(id, ct), notifier));
    }
    private static async Task<IResult> Run(Func<Task<SimulationResult>> scenario, FleetNotifier notifier) {
        var r = await scenario();
        // Persisted first; the invalidation goes out only afterwards.
        if (r.Notify && r.VehicleId is { } id) await notifier.PublishChange(id, r.PushKind is { } kind && r.Plate is { } plate ? new FleetPushAlert(kind, id, plate) : null);
        return r.Status switch {
            SimulationStatus.Done => Results.Ok(new { status = "done", vehicleId = r.VehicleId }),
            SimulationStatus.NoChange => Results.Conflict(new { status = r.Detail, vehicleId = r.VehicleId }),
            SimulationStatus.UnknownVehicle => Results.NotFound(),
            _ => Results.BadRequest(new { error = r.Detail })
        };
    }
}
