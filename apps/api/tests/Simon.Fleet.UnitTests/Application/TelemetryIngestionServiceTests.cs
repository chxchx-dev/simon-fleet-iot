using Simon.Fleet.Application;
using Simon.Fleet.Domain;
using Simon.Fleet.UnitTests.Support;
using Xunit;
namespace Simon.Fleet.UnitTests.Application;
public class TelemetryIngestionServiceTests {
    private const string Device = "DEV-TEST-0001";
    private readonly TestClock clock = new();
    private readonly InMemoryIngestionGateway gw = new();
    private readonly TelemetryIngestionService sut;
    private readonly Vehicle vehicle = new() { Id = Guid.NewGuid(), Plate = "T-1", DeviceSerial = Device, TankCapacity = 60 };
    private readonly DateTimeOffset t0;
    public TelemetryIngestionServiceTests() {
        gw.Vehicles.Add(vehicle); sut = new(gw, new FuelPrediction(), clock); t0 = clock.Now.AddMinutes(-30);
    }
    private IngestRequest Req(double minute, double fuel, Guid? id = null, string device = Device, double lat = 10.9) =>
        new(id ?? Guid.NewGuid(), device, t0.AddMinutes(minute), lat, -74.8, 40, fuel, 75);
    private async Task<IngestOutcome> Send(double minute, double fuel, Guid? id = null) => await sut.Ingest(Req(minute, fuel, id), CancellationToken.None);

    [Fact] public async Task FirstReadingIsAcceptedWithoutAlert() {
        var o = await Send(0, 10);
        Assert.Equal(IngestStatus.Accepted, o.Status); Assert.Equal(AlertChange.None, o.Alert); Assert.Equal(vehicle.Id, o.VehicleId);
        Assert.Single(gw.Readings); Assert.Empty(gw.Alerts);
    }
    [Fact] public async Task LowAutonomyCreatesAlert() {
        await Send(0, 10); var o = await Send(10, 8); // 12 L/h -> 40 min
        Assert.Equal(AlertChange.Created, o.Alert); var alert = Assert.Single(gw.Alerts);
        Assert.Equal(40, alert.AutonomyMinutes, 6); Assert.Null(alert.ResolvedAt); Assert.Equal(clock.Now, alert.CreatedAt);
    }
    [Fact] public async Task AutonomyAboveThresholdCreatesNoAlert() {
        await Send(0, 10); var o = await Send(10, 9.8); // 1.2 L/h -> ~490 min
        Assert.Equal(AlertChange.None, o.Alert); Assert.Empty(gw.Alerts);
    }
    [Fact] public async Task AutonomyOfAbout62MinutesDoesNotCreateAlert() {
        await Send(0, 7.2); var o = await Send(10, 6.2); // 6 L/h -> 62 min
        Assert.Equal(AlertChange.None, o.Alert); Assert.Empty(gw.Alerts);
    }
    [Fact] public async Task ActiveAlertIsUpdatedWhileStillLow() {
        await Send(0, 10); await Send(10, 8); var o = await Send(20, 6); // 12 L/h -> 30 min
        Assert.Equal(AlertChange.Updated, o.Alert); var alert = Assert.Single(gw.Alerts);
        Assert.Equal(30, alert.AutonomyMinutes, 6); Assert.Null(alert.ResolvedAt);
    }
    [Fact] public async Task AlertIsResolvedWhenAutonomyReaches65Minutes() {
        await Send(0, 10); await Send(10, 8); var o = await Send(20, 7.9); // regression slope ~6.3 L/h -> ~75 min
        Assert.Equal(AlertChange.Resolved, o.Alert); Assert.Equal(clock.Now, Assert.Single(gw.Alerts).ResolvedAt);
    }
    [Fact] public async Task AlertIsResolvedByRefuel() {
        await Send(0, 10); await Send(10, 8); var o = await Send(15, 30);
        Assert.Equal(AlertChange.Resolved, o.Alert); Assert.NotNull(Assert.Single(gw.Alerts).ResolvedAt);
    }
    [Fact] public async Task AlertIsKeptWhenNoEstimateIsAvailable() {
        await Send(0, 10); await Send(10, 8); // alert at 40 min
        var o = await Send(40, 7.98); // window cut at 15 min: only this reading + none -> no estimate; state kept
        Assert.Equal(AlertChange.None, o.Alert); Assert.Null(Assert.Single(gw.Alerts).ResolvedAt);
    }
    [Fact] public async Task DuplicateEventIsNotStoredTwice() {
        var id = Guid.NewGuid(); await Send(0, 10, id); var o = await Send(0, 10, id);
        Assert.Equal(IngestStatus.Duplicate, o.Status); Assert.Single(gw.Readings);
    }
    [Fact] public async Task DuplicateOfAlertCreatingEventDoesNotDuplicateAlert() {
        await Send(0, 10); var id = Guid.NewGuid(); await Send(10, 8, id); var o = await Send(10, 8, id);
        Assert.Equal(IngestStatus.Duplicate, o.Status); Assert.Single(gw.Alerts); Assert.Equal(2, gw.Readings.Count);
    }
    [Fact] public async Task UnknownDeviceIsRejected() {
        var o = await sut.Ingest(Req(0, 10, device: "DEV-NOPE"), CancellationToken.None);
        Assert.Equal(IngestStatus.UnknownDevice, o.Status); Assert.Empty(gw.Readings);
    }
    [Theory][InlineData(91.0)][InlineData(double.NaN)]
    public async Task InvalidPayloadIsRejected(double latitude) {
        var o = await sut.Ingest(Req(0, 10, lat: latitude), CancellationToken.None);
        Assert.Equal(IngestStatus.Invalid, o.Status); Assert.Empty(gw.Readings); Assert.Equal(0, gw.Transactions);
    }
    [Fact] public async Task NegativeFuelAndEmptyEventIdAreInvalid() {
        Assert.Equal(IngestStatus.Invalid, (await Send(0, -1)).Status);
        Assert.Equal(IngestStatus.Invalid, (await Send(0, 5, Guid.Empty)).Status);
    }
    [Fact] public async Task FutureTimestampBeyondToleranceIsInvalid() =>
        Assert.Equal(IngestStatus.Invalid, (await sut.Ingest(Req(31 + 10, 10), CancellationToken.None)).Status);
    [Fact] public async Task FuelAboveTankCapacityIsInvalid() {
        var o = await Send(0, 60.5);
        Assert.Equal(IngestStatus.Invalid, o.Status); Assert.Equal("fuel-exceeds-tank-capacity", o.Reason); Assert.Empty(gw.Readings);
    }
    [Fact] public async Task FuelEqualToCapacityIsAccepted() => Assert.Equal(IngestStatus.Accepted, (await Send(0, 60)).Status);
    [Fact] public async Task LateReadingIsStoredButDoesNotChangeAlertState() {
        await Send(0, 10); await Send(10, 8); // alert active, 40 min
        var o = await Send(5, 0.5);           // late, would be critical/refuel-like noise
        Assert.Equal(IngestStatus.Accepted, o.Status); Assert.True(o.Late); Assert.Equal(AlertChange.None, o.Alert);
        Assert.Equal(3, gw.Readings.Count); var alert = Assert.Single(gw.Alerts); Assert.Equal(40, alert.AutonomyMinutes, 6); Assert.Null(alert.ResolvedAt);
    }
    [Fact] public async Task LateRefuelReadingDoesNotResolveAlert() {
        await Send(0, 10); await Send(10, 8); await Send(5, 50);
        Assert.Null(Assert.Single(gw.Alerts).ResolvedAt);
    }
    [Fact] public async Task ReadingWithSameTimestampAsNewestIsTreatedAsLate() {
        await Send(0, 10); await Send(10, 8); var o = await Send(10, 7);
        Assert.True(o.Late); Assert.Equal(AlertChange.None, o.Alert);
    }
    [Fact] public async Task TimestampsAreStoredInUtc() {
        var local = new DateTimeOffset(t0.UtcDateTime.AddMinutes(1), TimeSpan.Zero).ToOffset(TimeSpan.FromHours(-5));
        await sut.Ingest(new(Guid.NewGuid(), Device, local, 10, -74, 10, 10, 20), CancellationToken.None);
        Assert.Equal(TimeSpan.Zero, gw.Readings.Single().RecordedAt.Offset);
    }
}
