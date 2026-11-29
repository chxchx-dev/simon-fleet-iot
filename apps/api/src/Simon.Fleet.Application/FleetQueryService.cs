namespace Simon.Fleet.Application;
public enum QueryStatus { Ok, NotFound, Invalid }
public sealed record QueryResult<T>(QueryStatus Status, T? Value = default, string? Error = null);
/// <summary>Read use cases. Role-based privacy is applied here: operators get masked device ids and no alerts.</summary>
public sealed class FleetQueryService(IFleetQueries queries, TimeProvider clock) {
    public const int DefaultHistoryLimit = 200, MaxHistoryLimit = 500;
    public async Task<SnapshotDto> Snapshot(bool admin, CancellationToken ct) {
        var vehicles = await queries.VehiclesWithLatest(ct);
        var dtos = vehicles.Select(x => new VehicleDto(x.Vehicle.Id, x.Vehicle.Plate, admin ? x.Vehicle.DeviceSerial : Privacy.Mask(x.Vehicle.DeviceSerial), x.Latest?.ToDto())).ToList();
        var alerts = admin ? await ActiveAlerts(ct) : [];
        IReadOnlyList<IncidentDto> incidents = admin ? (await queries.ActiveIncidents(ct)).Select(i => i.ToDto()).ToList() : [];
        return new(dtos, alerts, incidents, clock.GetUtcNow());
    }
    public async Task<IReadOnlyList<AlertDto>> ActiveAlerts(CancellationToken ct) => (await queries.ActiveAlerts(ct)).Select(a => a.ToDto()).ToList();
    public async Task<QueryResult<IReadOnlyList<TelemetryDto>>> History(Guid vehicleId, DateTimeOffset? from, DateTimeOffset? to, int? limit, CancellationToken ct) {
        var n = limit ?? DefaultHistoryLimit;
        if (n < 1 || n > MaxHistoryLimit) return new(QueryStatus.Invalid, Error: $"limit must be between 1 and {MaxHistoryLimit}");
        if (from is not null && to is not null && from > to) return new(QueryStatus.Invalid, Error: "from must not be after to");
        if (!await queries.VehicleExists(vehicleId, ct)) return new(QueryStatus.NotFound);
        var rows = await queries.History(vehicleId, from?.ToUniversalTime(), to?.ToUniversalTime(), n, ct);
        return new(QueryStatus.Ok, rows.Select(x => x.ToDto()).ToList());
    }
}
