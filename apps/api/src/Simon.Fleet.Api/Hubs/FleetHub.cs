using Microsoft.AspNetCore.SignalR;
using Simon.Fleet.Application;
namespace Simon.Fleet.Api;
/// <summary>
/// Realtime channel. Server-to-client only (no client-invokable methods). Events are invalidations carrying just the public vehicle id:
/// clients must re-fetch over REST, where the backend authorizes again. Authentication is required by the endpoint mapping.
/// </summary>
public sealed class FleetHub:Hub {
    public const string Path="/hubs/fleet", AdminsGroup="admins";
    public const string TelemetryUpdated="TelemetryUpdated", AlertsChanged="AlertsChanged";
    public override async Task OnConnectedAsync() {
        if(Context.User?.IsInRole("Admin")==true) await Groups.AddToGroupAsync(Context.ConnectionId,AdminsGroup);
        await base.OnConnectedAsync();
    }
}
/// <summary>Publishes invalidation events after the ingestion transaction has committed. Delivery is best effort (no outbox): failures are logged and never fail the ingestion; clients reconcile through the REST snapshot.</summary>
public sealed class FleetNotifier(IHubContext<FleetHub> hub,ILogger<FleetNotifier> log) {
    public async Task Publish(IngestOutcome outcome) {
        try {
            var payload=new { vehicleId = outcome.VehicleId };
            await hub.Clients.All.SendAsync(FleetHub.TelemetryUpdated,payload,CancellationToken.None);
            if(outcome.Alert!=AlertChange.None) await hub.Clients.Group(FleetHub.AdminsGroup).SendAsync(FleetHub.AlertsChanged,payload,CancellationToken.None);
        } catch(Exception ex) { log.LogWarning(ex,"Telemetry persisted; realtime delivery failed"); }
    }
}
