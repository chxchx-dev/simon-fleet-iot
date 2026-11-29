using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Api;

public sealed record PushSubscriptionRequest(string? ExpoPushToken);

public static class PushEndpoints {
    public static void MapPushEndpoints(this WebApplication app) {
        var push = app.MapGroup("/api/v1/push-subscriptions").RequireAuthorization();
        push.MapPost("", async ([FromBody] PushSubscriptionRequest request, ClaimsPrincipal principal, PushSubscriptionService service, CancellationToken ct) => {
            if (!Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Results.Unauthorized();
            var result = await service.Register(userId, request.ExpoPushToken, ct);
            return result == PushSubscriptionStatus.Registered ? Results.NoContent() : Results.BadRequest(new { error = "invalid-push-token" });
        }).RequireAuthorization(p => p.RequireRole(Roles.Admin, Roles.SuperAdmin));

        // Any signed-in role may revoke the token from this installation. This lets an operator login clean up a
        // token left behind if an admin logged out while the device was offline. Tokens are never returned by the API.
        push.MapDelete("/current", async ([FromBody] PushSubscriptionRequest request, PushSubscriptionService service, CancellationToken ct) => {
            var result = await service.Revoke(request.ExpoPushToken, ct);
            return result == PushSubscriptionStatus.Revoked ? Results.NoContent() : Results.BadRequest(new { error = "invalid-push-token" });
        });
    }
}
