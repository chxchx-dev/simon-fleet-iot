using System.Net;
using System.Text;
using System.Text.Json;
using Simon.Fleet.Application;
using Simon.Fleet.Infrastructure;
using Xunit;

namespace Simon.Fleet.UnitTests.Infrastructure;

public sealed class ExpoPushNotificationSenderTests {
    private const string Token = "ExpoPushToken[abcdefghijklmnop]";

    private sealed class Handler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond) : HttpMessageHandler {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => respond(request, cancellationToken);
    }

    private static readonly Guid VehicleId = Guid.Parse("854f30d5-3cf6-4853-8bfe-ee58d905ad9c");

    private static async Task<(JsonElement Message, string Raw)> Send(FleetPushAlert alert) {
        string? requestBody = null;
        var handler = new Handler(async (request, ct) => {
            Assert.Equal("https://exp.host/--/api/v2/push/send", request.RequestUri!.ToString());
            requestBody = await request.Content!.ReadAsStringAsync(ct);
            return new(HttpStatusCode.OK) { Content = new StringContent("{\"data\":[{\"status\":\"ok\",\"id\":\"ticket\"}]}", Encoding.UTF8, "application/json") };
        });
        var sender = new ExpoPushNotificationSender(new HttpClient(handler) { BaseAddress = new Uri("https://exp.host/--/api/v2/") });
        await sender.SendFleetAlert([Token, Token], alert, default);
        var message = Assert.Single(JsonDocument.Parse(requestBody!).RootElement.EnumerateArray()).Clone();
        return (message, requestBody!);
    }

    [Fact]
    public async Task LowFuelPushNamesTheEventAndPlateAndCarriesOnlyTheVehicleIdForNavigation() {
        var (message, raw) = await Send(new(PushEventKind.LowFuel, VehicleId, "SIM-001"));

        Assert.Equal(Token, message.GetProperty("to").GetString());
        Assert.Equal("Combustible bajo", message.GetProperty("title").GetString());
        Assert.Contains("SIM-001", message.GetProperty("body").GetString());
        var data = message.GetProperty("data");
        Assert.Equal("low-fuel", data.GetProperty("kind").GetString());
        Assert.Equal(VehicleId, data.GetProperty("vehicleId").GetGuid());
        Assert.Equal(3, data.EnumerateObject().Count());
        Assert.DoesNotContain("DEV-", raw, StringComparison.Ordinal);
        Assert.DoesNotContain("autonomy", raw.Replace("autonomía", ""), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task AccidentPushIsDistinctFromLowFuel() {
        var (message, _) = await Send(new(PushEventKind.Accident, VehicleId, "SIM-002"));

        Assert.Equal("Accidente reportado", message.GetProperty("title").GetString());
        Assert.Contains("SIM-002", message.GetProperty("body").GetString());
        Assert.Equal("accident", message.GetProperty("data").GetProperty("kind").GetString());
    }

    [Fact]
    public async Task ReportsProviderTicketFailureWithoutExposingPushToken() {
        var handler = new Handler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) {
            Content = new StringContent("{\"data\":[{\"status\":\"error\",\"details\":{\"error\":\"DeviceNotRegistered\"}}]}", Encoding.UTF8, "application/json")
        }));
        var sender = new ExpoPushNotificationSender(new HttpClient(handler) { BaseAddress = new Uri("https://exp.host/--/api/v2/") });

        var error = await Assert.ThrowsAsync<HttpRequestException>(() => sender.SendFleetAlert([Token], new(PushEventKind.LowFuel, VehicleId, "SIM-001"), default));

        Assert.DoesNotContain(Token, error.Message, StringComparison.Ordinal);
    }
}
