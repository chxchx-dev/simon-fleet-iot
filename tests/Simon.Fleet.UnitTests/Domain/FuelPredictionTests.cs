using Simon.Fleet.Domain;
using Xunit;
namespace Simon.Fleet.UnitTests.Domain;
public class FuelPredictionTests {
    private static TelemetryRecord At(double fuel, double minutes) => new() { Id = Guid.NewGuid(), FuelLiters = fuel, RecordedAt = DateTimeOffset.UnixEpoch.AddMinutes(minutes) };
    private static double? Est(params (double fuel, double min)[] points) => new FuelPrediction().Estimate(points.Select(p => At(p.fuel, p.min)).ToList());
    [Fact] public void TwoReadingsPredict40Minutes() => Assert.Equal(40, Est((10, 0), (8, 10))!.Value, 6);
    [Fact] public void LinearWindowMatchesTwoPointResult() => Assert.Equal(40, Est((12, 0), (11, 5), (10, 10), (9, 15), (8, 20))!.Value, 6);
    [Fact] public void NoisyWindowIsCloserToTrueValueThanLastTwoReadings() {
        // True consumption 6 L/h (0.1 L/min) with +-0.3 L sensor noise; true autonomy at the last reading is 8.8 / 6 * 60 = 88 min.
        var window = new[] { (10.2, 0.0), (9.7, 2), (9.9, 4), (9.3, 6), (9.3, 8), (8.8, 10) };
        var smooth = Est(window)!.Value; var lastTwo = Est(window[^2], window[^1])!.Value;
        Assert.True(Math.Abs(smooth - 88) < Math.Abs(lastTwo - 88), $"smooth={smooth} lastTwo={lastTwo}");
    }
    [Fact] public void NoEstimateWithSingleReading() => Assert.Null(Est((8, 0)));
    [Fact] public void NoEstimateWithoutHistory() => Assert.Null(new FuelPrediction().Estimate([At(8, 0)]));
    [Fact] public void NoEstimateWithEmptyWindow() => Assert.Null(new FuelPrediction().Estimate([]));
    [Fact] public void NoEstimateForRefuelAsLatestReading() => Assert.Null(Est((10, 0), (20, 10)));
    [Fact] public void RefuelCutsWindow_UsesOnlyReadingsAfterRefuel() {
        // 5 -> refuel to 30 -> then 30 -> 28 in 10 minutes (5 L/h per step shown) (12 L/h): autonomy = 28/12*60 = 140
        Assert.Equal(140, Est((6, 0), (5, 5), (30, 10), (29, 15), (28, 20))!.Value, 6);
    }
    [Fact] public void SmallIncreaseUnderOneLiterIsNotARefuel() => Assert.NotNull(Est((10, 0), (10.5, 5), (9, 10)));
    [Fact] public void NoEstimateForZeroConsumption() => Assert.Null(Est((10, 0), (10, 10)));
    [Fact] public void NoEstimateForIncreasingFuelUnderThreshold() => Assert.Null(Est((10, 0), (10.4, 10)));
    [Fact] public void NoEstimateForOutOfOrder() => Assert.Null(Est((10, 10), (8, 0)));
    [Fact] public void NoEstimateForSameTimestamp() => Assert.Null(Est((10, 5), (8, 5)));
    [Fact] public void ReadingsOlderThanFifteenMinutesAreIgnored() => Assert.Null(Est((10, 0), (8, 30)));
    [Fact] public void OnlyLastTenSamplesAreUsed() {
        // 12 readings 1 min apart: early ones consume fast (1 L/min), last 10 consume slowly (0.1 L/min = 6 L/h)
        var pts = new List<(double, double)> { (50, 0), (40, 1) };
        for (int i = 0; i < 10; i++) pts.Add((30 - 0.1 * i, 2 + i));
        var current = pts[^1].Item1; // 29.1
        Assert.Equal(current / 6 * 60, Est(pts.ToArray())!.Value, 4);
    }
    [Fact] public void NegativeCurrentFuelIsRejected() => Assert.Null(Est((10, 0), (-1, 10)));
    [Fact] public void NanFuelIsRejected() => Assert.Null(Est((10, 0), (double.NaN, 10)));
    [Fact] public void EmptyTankGivesZeroMinutes() => Assert.Equal(0, Est((1, 0), (0, 10))!.Value, 6);
    [Theory][InlineData(59, true)][InlineData(60, false)][InlineData(61, false)][InlineData(0, true)][InlineData(-1, false)]
    public void Threshold(double minutes, bool alert) => Assert.Equal(alert, FuelPrediction.ShouldAlert(minutes));
    [Fact] public void NoAlertWithoutEstimate() => Assert.False(FuelPrediction.ShouldAlert(null));
}
