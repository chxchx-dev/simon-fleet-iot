using Simon.Fleet.Domain;
using Xunit;
namespace Simon.Fleet.UnitTests.Domain;
public class FuelPredictionTests {
    private static TelemetryRecord At(double fuel, int minutes) => new() { FuelLiters = fuel, RecordedAt = DateTimeOffset.UnixEpoch.AddMinutes(minutes) };
    [Fact] public void Predicts40Minutes() => Assert.Equal(40, new FuelPrediction().Estimate(At(10, 0), At(8, 10))!.Value, 6);
    [Theory][InlineData(59, true)][InlineData(60, false)][InlineData(61, false)][InlineData(0, true)][InlineData(-1, false)]
    public void Threshold(double minutes, bool alert) => Assert.Equal(alert, FuelPrediction.ShouldAlert(minutes));
    [Fact] public void NoAlertWithoutEstimate() => Assert.False(FuelPrediction.ShouldAlert(null));
    [Fact] public void NoEstimateForRefuel() => Assert.Null(new FuelPrediction().Estimate(At(10, 0), At(20, 10)));
    [Fact] public void NoEstimateForZeroConsumption() => Assert.Null(new FuelPrediction().Estimate(At(10, 0), At(10, 10)));
    [Fact] public void NoEstimateForOutOfOrder() => Assert.Null(new FuelPrediction().Estimate(At(10, 10), At(8, 0)));
    [Fact] public void NoEstimateWithoutHistory() => Assert.Null(new FuelPrediction().Estimate(null, At(8, 0)));
}
