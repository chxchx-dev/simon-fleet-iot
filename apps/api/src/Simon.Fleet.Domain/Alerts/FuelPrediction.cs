namespace Simon.Fleet.Domain;
public interface IFuelPrediction {
    /// <summary>Estimated autonomy in minutes from a chronological window of readings whose last item is the current reading; null when not estimable.</summary>
    double? Estimate(IReadOnlyList<TelemetryRecord> chronologicalWindow);
}
/// <summary>
/// Short-window consumption estimate (ADR 004): up to <see cref="MaxSamples"/> readings within <see cref="WindowMinutes"/> minutes of the
/// current one, cut at the last refuel (increase greater than <see cref="RefuelLiters"/> L). Consumption (L/h) is the negated least-squares slope of
/// litres over time; autonomy (minutes) = current litres / consumption * 60. Deterministic, not ML.
/// </summary>
public sealed class FuelPrediction : IFuelPrediction {
    public const int MaxSamples = 10;
    public const double WindowMinutes = 15;
    public const double RefuelLiters = 1;
    public const double MinSegmentDropLiters = 0.001;
    public const double AlertBelowMinutes = 60;
    public const double ResolveAtMinutes = 65;

    public double? Estimate(IReadOnlyList<TelemetryRecord> window) {
        if (window.Count < 2) return null;
        var current = window[^1];
        if (!double.IsFinite(current.FuelLiters) || current.FuelLiters < 0) return null;
        var cutoff = current.RecordedAt.AddMinutes(-WindowMinutes);
        var segment = new List<TelemetryRecord> { current };
        for (int i = window.Count - 2; i >= 0 && segment.Count < MaxSamples; i--) {
            var r = window[i];
            if (r.RecordedAt < cutoff || r.RecordedAt >= segment[^1].RecordedAt) break; // outside window or not strictly earlier
            if (!double.IsFinite(r.FuelLiters) || r.FuelLiters < 0) break;
            if (segment[^1].FuelLiters > r.FuelLiters + RefuelLiters) break; // refuel between r and the next reading
            segment.Add(r);
        }
        if (segment.Count < 2) return null;
        segment.Reverse();
        var t0 = segment[0].RecordedAt;
        var ts = segment.Select(x => (x.RecordedAt - t0).TotalHours).ToArray();
        var fs = segment.Select(x => x.FuelLiters).ToArray();
        double mt = ts.Average(), mf = fs.Average(), sxx = 0, sxy = 0;
        for (int i = 0; i < ts.Length; i++) { sxx += (ts[i] - mt) * (ts[i] - mt); sxy += (ts[i] - mt) * (fs[i] - mf); }
        if (sxx <= 0) return null;
        var litersPerHour = -sxy / sxx;
        if (litersPerHour <= 0 || litersPerHour * ts[^1] <= MinSegmentDropLiters) return null;
        var estimate = current.FuelLiters / litersPerHour * 60;
        return double.IsFinite(estimate) ? estimate : null;
    }
    public static bool ShouldAlert(double? minutes) => minutes is >= 0 and < AlertBelowMinutes;
}
