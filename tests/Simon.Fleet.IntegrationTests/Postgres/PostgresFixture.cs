using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;
namespace Simon.Fleet.IntegrationTests.Postgres;
[CollectionDefinition(Name)] public sealed class PostgresCollection : ICollectionFixture<PostgresFixture> { public const string Name = "postgres"; }
/// <summary>
/// One real PostgreSQL 17 container per test run (Testcontainers, needs a Docker-compatible daemon). Each test gets its own database inside it,
/// so tests are isolated without paying a container start each time. Set TEST_POSTGRES_CONNECTION to reuse an existing server instead
/// (e.g. a Compose service); the account needs CREATEDB.
/// </summary>
public sealed class PostgresFixture : IAsyncLifetime {
    private PostgreSqlContainer? container;
    private string adminConnection = "";
    public async Task InitializeAsync() {
        var external = Environment.GetEnvironmentVariable("TEST_POSTGRES_CONNECTION");
        if (!string.IsNullOrWhiteSpace(external)) { adminConnection = external; return; }
        container = new PostgreSqlBuilder("postgres:17-alpine").Build();
        await container.StartAsync();
        adminConnection = container.GetConnectionString();
    }
    public async Task DisposeAsync() { if (container is not null) await container.DisposeAsync(); }
    /// <summary>Creates an empty database and returns its connection string (the API applies migrations and seed at startup).</summary>
    public async Task<string> CreateDatabase() {
        var name = "t_" + Guid.NewGuid().ToString("N");
        await using (var admin = new NpgsqlConnection(adminConnection)) {
            await admin.OpenAsync();
            await using var cmd = new NpgsqlCommand($"CREATE DATABASE \"{name}\"", admin); await cmd.ExecuteNonQueryAsync();
        }
        return new NpgsqlConnectionStringBuilder(adminConnection) { Database = name, Pooling = true, MaxPoolSize = 50 }.ConnectionString;
    }
}
