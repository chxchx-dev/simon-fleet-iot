using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Simon.Fleet.Api;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
using Simon.Fleet.Infrastructure;
using System.Net.Http.Json;
namespace Simon.Fleet.IntegrationTests.Support;
/// <summary>Clock running a fixed offset from real time (used to mint tokens that expire in a few seconds of real time).</summary>
public sealed class OffsetClock(TimeSpan offset) : TimeProvider { public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + offset; }
/// <summary>API host without a database: in-memory ingestion port, capturing log provider and optional JWT clock / failing hub.</summary>
public sealed class HubTestFactory : WebApplicationFactory<Program> {
    public const string Secret = "integration-test-secret-integration-test", DeviceKey = "integration-test-device-key";
    public FakeIngestionGateway Gateway { get; } = new();
    public CapturingLoggerProvider Logs { get; } = new();
    public TimeProvider JwtClock { get; init; } = TimeProvider.System;
    public bool FailingHub { get; init; }
    protected override void ConfigureWebHost(IWebHostBuilder builder) {
        builder.UseSetting("Security:JwtSecret", Secret);
        builder.UseSetting("Security:DeviceKey", DeviceKey);
        builder.UseSetting("ConnectionStrings:Fleet", "Host=127.0.0.1;Port=1;Database=none;Username=x;Password=x");
        builder.ConfigureLogging(l => { l.SetMinimumLevel(LogLevel.Trace); l.AddProvider(Logs); });
        builder.ConfigureServices(s => {
            s.RemoveAll<IIngestionGateway>(); s.AddSingleton<IIngestionGateway>(Gateway);
            s.RemoveAll<ManualJwt>(); s.AddSingleton(new ManualJwt(Secret, JwtClock));
            if (FailingHub) { s.RemoveAll<IHubContext<FleetHub>>(); s.AddSingleton<IHubContext<FleetHub>, ThrowingHubContext>(); }
        });
    }
    public string Token(string role, TimeProvider? clock = null) => new ManualJwt(Secret, clock ?? TimeProvider.System).Issue(new User { Id = Guid.NewGuid(), Role = role, Email = "t@t" });
    public HubConnection Connect(string? token) {
        _ = Server; // start the host
        return new HubConnectionBuilder().WithUrl(new Uri(Server.BaseAddress, FleetHub.Path), o => {
            o.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.WebSockets;
            o.HttpMessageHandlerFactory = _ => Server.CreateHandler();
            // Like the browser client, the WebSocket carries the token as access_token in the query string (headers are not available there).
            o.WebSocketFactory = (ctx, ct) => new ValueTask<System.Net.WebSockets.WebSocket>(Server.CreateWebSocketClient().ConnectAsync(token is null ? ctx.Uri : new UriBuilder(ctx.Uri) { Query = ctx.Uri.Query.TrimStart('?') + "&access_token=" + Uri.EscapeDataString(token) }.Uri, ct));
            if (token is not null) o.AccessTokenProvider = () => Task.FromResult<string?>(token);
        }).Build();
    }
    public async Task<HttpResponseMessage> PostTelemetry(double fuel, DateTimeOffset at, Guid? eventId = null) {
        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/telemetry") { Content = JsonContent.Create(new IngestRequest(eventId ?? Guid.NewGuid(), Gateway.Vehicle.DeviceSerial, at, 10.9, -74.8, 40, fuel, 75)) };
        request.Headers.Add("X-Device-Key", DeviceKey);
        return await client.SendAsync(request);
    }
    private sealed class ThrowingHubContext : IHubContext<FleetHub> {
        public IHubClients Clients => throw new InvalidOperationException("hub down");
        public IGroupManager Groups => throw new InvalidOperationException("hub down");
    }
}
