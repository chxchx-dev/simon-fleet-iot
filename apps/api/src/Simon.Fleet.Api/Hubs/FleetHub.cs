using Microsoft.AspNetCore.SignalR;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Api;
/// <summary>
/// Realtime channel. Server-to-client only (no client-invokable methods). Events are invalidations carrying just the public vehicle id:
/// clients must re-fetch over REST, where the backend authorizes again. Authentication is required by the endpoint mapping.
/// </summary>
public sealed class FleetHub:Hub {
    public const string Path="/hubs/fleet", AdminsGroup="admins";
    public const string TelemetryUpdated="TelemetryUpdated", AlertsChanged="AlertsChanged";
    public override async Task OnConnectedAsync() {
        if(Roles.CanSeeAlerts(Context.User?.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value)) await Groups.AddToGroupAsync(Context.ConnectionId,AdminsGroup);
        await base.OnConnectedAsync();
    }
}
/// <summary>Publishes invalidation events after the ingestion transaction has committed. Delivery is best effort (no outbox): failures are logged and never fail the ingestion; clients reconcile through the REST snapshot.</summary>
public sealed class FleetNotifier(
    IHubContext<FleetHub> hub,
    IPushSubscriptionStore subscriptions,
    IPushNotificationSender pushSender,
    IConfiguration configuration,
    ILogger<FleetNotifier> log) {
    public async Task Publish(IngestOutcome outcome) {
        try {
            var payload=new { vehicleId = outcome.VehicleId };
            await hub.Clients.All.SendAsync(FleetHub.TelemetryUpdated,payload,CancellationToken.None);
            if(outcome.Alert!=AlertChange.None) await hub.Clients.Group(FleetHub.AdminsGroup).SendAsync(FleetHub.AlertsChanged,payload,CancellationToken.None);
        } catch(Exception ex) { log.LogWarning(ex,"Telemetry persisted; realtime delivery failed"); }
        if(outcome is { Alert: AlertChange.Created, VehicleId: { } id, Plate: { } plate }) await NotifyAdmins(new FleetPushAlert(PushEventKind.LowFuel,id,plate),CancellationToken.None);
    }
    /// <summary>Invalidation after a persisted state change that is not a device reading (simulation panel: incidents, forced alerts).</summary>
    public async Task PublishChange(Guid vehicleId, FleetPushAlert? alert = null) {
        try {
            var payload=new { vehicleId };
            await hub.Clients.All.SendAsync(FleetHub.TelemetryUpdated,payload,CancellationToken.None);
            await hub.Clients.Group(FleetHub.AdminsGroup).SendAsync(FleetHub.AlertsChanged,payload,CancellationToken.None);
        } catch(Exception ex) { log.LogWarning(ex,"State persisted; realtime delivery failed"); }
        if(alert is not null) await NotifyAdmins(alert,CancellationToken.None);
    }

    private async Task NotifyAdmins(FleetPushAlert alert, CancellationToken ct) {
        if(!configuration.GetValue<bool>("Push:Enabled")) return;
        try {
            var tokens=await subscriptions.AdminTokens(ct);
            if(tokens.Count>0) await pushSender.SendFleetAlert(tokens,alert,ct);
        } catch(Exception ex) { log.LogWarning(ex,"State persisted; admin push notification was not accepted"); }
    }
}
