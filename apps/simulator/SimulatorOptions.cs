namespace Simon.Fleet.Simulator;

/// <summary>Configuration read from environment variables.</summary>
public sealed record SimulatorOptions(
    Uri ApiUrl, string DeviceKey, string Scenario, int Vehicles, double IntervalSeconds, int Seed, int MaxTicks, double MotionScale)
{
    public static SimulatorOptions FromEnvironment(Func<string, string?> get)
    {
        var key = get("DEVICE_API_KEY");
        if (string.IsNullOrWhiteSpace(key)) throw new InvalidOperationException("DEVICE_API_KEY required");
        var options = new SimulatorOptions(
            new Uri(get("API_URL") ?? "http://localhost:8080"),
            key,
            get("SCENARIO") ?? "low-fuel",
            ParseInt(get, "VEHICLES", 8),
            ParseDouble(get, "INTERVAL_SECONDS", 3),
            ParseInt(get, "SEED", 42),
            ParseInt(get, "MAX_TICKS", 0),
            ParseDouble(get, "MOTION_SCALE", 8));
        if (options.Vehicles is < 1 or > 100) throw new InvalidOperationException("VEHICLES must be between 1 and 100");
        if (options.IntervalSeconds is < 0.2 or > 600) throw new InvalidOperationException("INTERVAL_SECONDS must be between 0.2 and 600");
        if (options.MaxTicks < 0) throw new InvalidOperationException("MAX_TICKS must be >= 0 (0 = run until stopped)");
        if (options.MotionScale is < 1 or > 100) throw new InvalidOperationException("MOTION_SCALE must be between 1 and 100");
        return options;
    }

    private static int ParseInt(Func<string, string?> get, string name, int fallback) =>
        get(name) is { Length: > 0 } v ? (int.TryParse(v, out var n) ? n : throw new InvalidOperationException($"{name} must be an integer")) : fallback;

    private static double ParseDouble(Func<string, string?> get, string name, double fallback) =>
        get(name) is { Length: > 0 } v
            ? (double.TryParse(v, System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : throw new InvalidOperationException($"{name} must be a number"))
            : fallback;
}
