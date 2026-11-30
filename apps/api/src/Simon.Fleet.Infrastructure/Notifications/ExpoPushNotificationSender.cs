using System.Net.Http.Json;
using System.Text.Json;
using Simon.Fleet.Application;
namespace Simon.Fleet.Infrastructure;

/// <summary>Expo Push Service adapter. Admin-only content: event type + plate; the vehicle id in data lets the app open it, and the app still re-fetches authorized data.</summary>
public sealed class ExpoPushNotificationSender(HttpClient client) : IPushNotificationSender {
    private const int MaxBatchSize = 100;
    private const string ChannelId = "fleet-alerts";

    public async Task SendFleetAlert(IReadOnlyList<string> expoPushTokens, FleetPushAlert alert, CancellationToken ct) {
        var (title, body, kind) = Describe(alert);
        foreach (var batch in expoPushTokens.Distinct(StringComparer.Ordinal).Chunk(MaxBatchSize)) {
            var messages = batch.Select(token => new ExpoMessage(
                token,
                title,
                body,
                new { type = "fleet-alert", kind, vehicleId = alert.VehicleId },
                "high",
                ChannelId,
                $"{kind}:{alert.VehicleId}",
                3600)).ToArray();
            using var response = await client.PostAsJsonAsync("push/send", messages, ct);
            if (!response.IsSuccessStatusCode)
                throw new HttpRequestException($"Expo Push Service returned HTTP {(int)response.StatusCode}.", null, response.StatusCode);
            await EnsureAccepted(response, ct);
        }
    }

    private static (string Title, string Body, string Kind) Describe(FleetPushAlert alert) => alert.Kind switch {
        PushEventKind.Accident => ("Accidente reportado", $"{alert.Plate}: se registró un accidente. Toca para ver su ubicación.", "accident"),
        _ => ("Combustible bajo", $"{alert.Plate}: autonomía menor a 60 min. Toca para ver su ubicación.", "low-fuel")
    };

    private static async Task EnsureAccepted(HttpResponseMessage response, CancellationToken ct) {
        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        using var body = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
        if (!body.RootElement.TryGetProperty("data", out var tickets) || tickets.ValueKind != JsonValueKind.Array)
            throw new HttpRequestException("Expo Push Service returned an invalid ticket response.");
        foreach (var ticket in tickets.EnumerateArray()) {
            if (ticket.TryGetProperty("status", out var status) && status.GetString() == "error") {
                var code = ticket.TryGetProperty("details", out var details) && details.TryGetProperty("error", out var error)
                    ? error.GetString() : null;
                throw new HttpRequestException($"Expo Push Service rejected a notification ({code ?? "unknown"}).");
            }
        }
    }

    private sealed record ExpoMessage(string To, string Title, string Body, object Data, string Priority, string ChannelId, string CollapseId, int Ttl);
}
