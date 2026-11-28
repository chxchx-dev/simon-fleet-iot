using Microsoft.AspNetCore.SignalR;
using Simon.Fleet.Application;
using Simon.Fleet.Infrastructure;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
namespace Simon.Fleet.Api;
/// <summary>Response of POST /telemetry. Duplicate events return 200 with status "duplicate" so device retries are idempotent and safe.</summary>
public record IngestResponse(string Status, Guid? VehicleId, string Alert, bool Late);
public static class FleetEndpoints {
    public static void MapFleetApi(this WebApplication app, string deviceKey) {
        var api = app.MapGroup("/api/v1");
        api.MapPost("/auth/login", async (LoginRequest request, IUserStore users, ManualJwt jwt, CancellationToken ct) => {
            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrEmpty(request.Password) || request.Email.Length > 254 || request.Password.Length > 256) return Results.BadRequest();
            var user = await users.FindUser(request.Email.Trim(), ct);
            // Always run one PBKDF2 verification (dummy hash when the user does not exist) so timing does not reveal valid emails.
            var passwordOk = PasswordHasher.Verify(request.Password, user?.PasswordHash ?? PasswordHasher.DummyHash);
            if (user is null || !passwordOk) return Results.Unauthorized();
            return Results.Ok(new Session(jwt.Issue(user), user.Id.ToString(), user.Role));
        }).RequireRateLimiting(RateLimiting.LoginPolicy);
        api.MapGet("/auth/me", (ClaimsPrincipal user) => Results.Ok(new { userId = user.FindFirstValue(ClaimTypes.NameIdentifier), role = user.FindFirstValue(ClaimTypes.Role) })).RequireAuthorization();
        api.MapGet("/fleet/snapshot", async (ClaimsPrincipal user, FleetQueryService svc, CancellationToken ct) => Results.Ok(await svc.Snapshot(user.IsInRole("Admin"), ct))).RequireAuthorization();
        // Optional from/to (ISO-8601 UTC) and limit (1..500, default 200). Unparseable values yield 400 from model binding.
        api.MapGet("/vehicles/{id:guid}/telemetry", async (Guid id, DateTimeOffset? from, DateTimeOffset? to, int? limit, FleetQueryService svc, CancellationToken ct) => {
            var result = await svc.History(id, from, to, limit, ct);
            return result.Status switch {
                QueryStatus.Ok => Results.Ok(result.Value),
                QueryStatus.NotFound => Results.NotFound(),
                _ => Results.BadRequest(new { error = result.Error })
            };
        }).RequireAuthorization();
        api.MapGet("/alerts", async (FleetQueryService svc, CancellationToken ct) => Results.Ok(await svc.ActiveAlerts(ct))).RequireAuthorization(p => p.RequireRole("Admin"));
        api.MapPost("/telemetry", async (IngestRequest request, HttpRequest http, TelemetryIngestionService ingestion, IHubContext<FleetHub> hub, ILogger<FleetHub> log, CancellationToken ct) => {
            var supplied = http.Headers["X-Device-Key"].ToString();
            if (!CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(supplied)), SHA256.HashData(Encoding.UTF8.GetBytes(deviceKey)))) return Results.Unauthorized();
            var outcome = await ingestion.Ingest(request, ct);
            switch (outcome.Status) {
                case IngestStatus.Invalid: return Results.BadRequest(new { error = outcome.Reason });
                case IngestStatus.UnknownDevice: return Results.NotFound();
                case IngestStatus.Duplicate: return Results.Ok(new IngestResponse("duplicate", outcome.VehicleId, "none", false));
            }
            // Persisted (transaction committed) before any notification. Invalidation only: no serial or alert payload on the shared channel.
            try {
                await hub.Clients.All.SendAsync("TelemetryUpdated", new { vehicleId = outcome.VehicleId }, CancellationToken.None);
                if (outcome.Alert != AlertChange.None) await hub.Clients.Group("admins").SendAsync("AlertsChanged", new { vehicleId = outcome.VehicleId }, CancellationToken.None);
            } catch (Exception ex) { log.LogWarning(ex, "Telemetry persisted; realtime delivery failed"); }
            return Results.Ok(new IngestResponse("accepted", outcome.VehicleId, outcome.Alert.ToString().ToLowerInvariant(), outcome.Late));
        });
    }
}
