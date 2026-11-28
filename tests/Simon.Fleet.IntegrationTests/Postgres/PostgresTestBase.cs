using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Simon.Fleet.Infrastructure;
using Xunit;
namespace Simon.Fleet.IntegrationTests.Postgres;
/// <summary>Fresh database (migrated + seeded by the API at startup) and API host per test.</summary>
[Collection(PostgresCollection.Name)]
[Trait("Category", "Integration")]
public abstract class PostgresTestBase(PostgresFixture postgres) : IAsyncLifetime {
    private readonly List<ApiHost> hosts = [];
    protected string Connection = "";
    protected ApiHost Api = null!;
    public async Task InitializeAsync() { Connection = await postgres.CreateDatabase(); Api = NewHost(); _ = Api.Server; }
    public async Task DisposeAsync() { foreach (var h in hosts) await h.DisposeAsync(); }
    protected ApiHost NewHost() { var h = new ApiHost(Connection); hosts.Add(h); return h; }
    /// <summary>Stops the current host and starts a new one on the same database (process restart).</summary>
    protected async Task Restart() { await Api.DisposeAsync(); hosts.Remove(Api); Api = NewHost(); _ = Api.Server; }
    protected async Task<T> Db<T>(Func<FleetDb, Task<T>> query) { using var scope = Api.Services.CreateScope(); return await query(scope.ServiceProvider.GetRequiredService<FleetDb>()); }
    protected Task<int> TelemetryRows(Guid vehicleId) => Db(d => d.Telemetry.CountAsync(t => t.VehicleId == vehicleId));
}
