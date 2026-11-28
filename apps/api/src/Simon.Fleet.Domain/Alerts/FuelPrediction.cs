namespace Simon.Fleet.Domain;
public interface IFuelPrediction { double? Estimate(TelemetryRecord? previous, TelemetryRecord current); }
public sealed class FuelPrediction : IFuelPrediction {
    public double? Estimate(TelemetryRecord? previous, TelemetryRecord current) {
        if (previous is null || current.RecordedAt <= previous.RecordedAt) return null;
        if (!double.IsFinite(current.FuelLiters) || !double.IsFinite(previous.FuelLiters) || current.FuelLiters < 0) return null;
        var hours = (current.RecordedAt - previous.RecordedAt).TotalHours;
        var consumed = previous.FuelLiters - current.FuelLiters;
        if (hours <= 0 || hours > 1 || consumed <= 0.001) return null;
        var estimate = current.FuelLiters / (consumed / hours) * 60;
        return double.IsFinite(estimate) ? estimate : null;
    }
    public static bool ShouldAlert(double? minutes) => minutes is >= 0 and < 60;
}
