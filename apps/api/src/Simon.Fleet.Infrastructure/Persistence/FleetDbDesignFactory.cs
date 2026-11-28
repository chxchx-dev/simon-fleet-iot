using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
namespace Simon.Fleet.Infrastructure;
/// <summary>Design-time only (dotnet ef). Uses a placeholder connection string; migrations never connect to it.</summary>
public sealed class FleetDbDesignFactory : IDesignTimeDbContextFactory<FleetDb> {
    public FleetDb CreateDbContext(string[] args) {
        var cs = Environment.GetEnvironmentVariable("ConnectionStrings__Fleet") ?? "Host=localhost;Database=simon_fleet_design;Username=design;Password=design";
        return new FleetDb(new DbContextOptionsBuilder<FleetDb>().UseNpgsql(cs).Options);
    }
}
