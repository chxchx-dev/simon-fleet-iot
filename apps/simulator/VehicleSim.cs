namespace Simon.Fleet.Simulator;

/// <summary>How a vehicle drives and how much it consumes.</summary>
public sealed record VehicleProfile(double MinCruiseKmh, double MaxCruiseKmh, double StopChancePerTick, double FuelFactor)
{
    public static readonly VehicleProfile City = new(25, 55, 0.12, 1.0);
    /// <summary>Non-stop highway-style driving: constant, high consumption, used to make a low-autonomy case reproducible.</summary>
    public static readonly VehicleProfile Heavy = new(45, 60, 0, 1.0);
}

/// <summary>
/// One simulated vehicle: chains trips between places of a road network (A → B → C …), stops now and then, consumes fuel in proportion to speed
/// (idle 1.2 L/h + 0.18 L/h per km/h) and warms its engine towards a speed-dependent temperature.
/// Deterministic for a given seed. Units: km/h, litres, degrees Celsius, seconds.
/// </summary>
public sealed class VehicleSim
{
    public const double TankLiters = 60;
    private const double IdleLitersPerHour = 1.2;
    private const double LitersPerHourPerKmh = 0.18;
    private const double AccelerationKmhPerSecond = 8;

    private const int DwellMinTicks = 3, DwellMaxTicks = 8;

    private readonly RoadNetwork _network;
    private readonly Random _rng;
    private readonly VehicleProfile _profile;
    private Route _route = null!;
    private double _distanceMeters;
    private int _dwellTicks;
    private double _targetKmh;
    private int _stopTicks;

    public VehicleSim(int index, RoadNetwork network, int seed, VehicleProfile profile, double startFuelLiters)
    {
        Index = index;
        DeviceId = $"DEV-DEMO-{index + 1:0000}";
        _network = network;
        _profile = profile;
        _rng = new Random(seed + index * 7919);
        var places = network.Places;
        Origin = places[_rng.Next(places.Count)];
        PlanTrip();
        _distanceMeters = _rng.NextDouble() * _route.LengthMeters * 0.5; // spread the fleet along its first leg
        _targetKmh = PickCruise();
        SpeedKmh = _targetKmh;
        FuelLiters = Math.Clamp(startFuelLiters, 0, TankLiters);
        TemperatureCelsius = 70 + 0.25 * SpeedKmh;
        UpdatePosition();
    }

    public int Index { get; }
    public string DeviceId { get; }
    /// <summary>Place the current trip started from.</summary>
    public string Origin { get; private set; } = "";
    /// <summary>Place the vehicle is heading to (or waiting at).</summary>
    public string Destination { get; private set; } = "";
    /// <summary>Completed trips since the simulation started.</summary>
    public int TripsCompleted { get; private set; }
    public double Latitude { get; private set; }
    public double Longitude { get; private set; }
    public double SpeedKmh { get; private set; }
    public double FuelLiters { get; private set; }
    public double TemperatureCelsius { get; private set; }

    /// <summary>Advance the vehicle by <paramref name="seconds"/>. <paramref name="motionScale"/> speeds up only the ground covered (demo aid); fuel and speed stay physical.</summary>
    public void Step(double seconds, double motionScale = 1)
    {
        if (FuelLiters <= 0)
        {
            // Empty tank: the vehicle coasts to a halt and stays put until refuelled.
            _targetKmh = 0;
            _stopTicks = Math.Max(_stopTicks, 1);
        }
        else if (_dwellTicks > 0)
        {
            // Arrived: wait at the destination, then pick the next one.
            _dwellTicks--;
            _targetKmh = 0;
            if (_dwellTicks == 0) PlanTrip();
        }
        else if (_stopTicks > 0) { _stopTicks--; _targetKmh = 0; }
        else if (_rng.NextDouble() < _profile.StopChancePerTick) { _stopTicks = _rng.Next(2, 5); _targetKmh = 0; }
        else if (_targetKmh == 0 || _rng.NextDouble() < 0.2) _targetKmh = PickCruise();

        var maxDelta = AccelerationKmhPerSecond * seconds;
        SpeedKmh += Math.Clamp(_targetKmh - SpeedKmh, -maxDelta, maxDelta);
        if (SpeedKmh > 0) SpeedKmh = Math.Max(0, SpeedKmh + (_rng.NextDouble() - 0.5) * 2);

        if (_dwellTicks == 0)
        {
            _distanceMeters += SpeedKmh / 3.6 * seconds * motionScale;
            if (_distanceMeters >= _route.LengthMeters)
            {
                _distanceMeters = _route.LengthMeters;
                _dwellTicks = _rng.Next(DwellMinTicks, DwellMaxTicks + 1);
                TripsCompleted++;
                SpeedKmh = 0;
                _targetKmh = 0;
            }
        }
        UpdatePosition();

        var litersPerHour = (IdleLitersPerHour + LitersPerHourPerKmh * SpeedKmh) * _profile.FuelFactor;
        FuelLiters = Math.Max(0, FuelLiters - litersPerHour * seconds / 3600);

        var targetTemp = 70 + 0.25 * SpeedKmh + (_rng.NextDouble() - 0.5) * 2;
        TemperatureCelsius = Math.Clamp(TemperatureCelsius + (targetTemp - TemperatureCelsius) * 0.15, 60, 110);
    }

    public void SetFuel(double liters) => FuelLiters = Math.Clamp(liters, 0, TankLiters);

    /// <summary>Pick a new destination different from the current place and route there along the shortest path.</summary>
    private void PlanTrip()
    {
        var current = Destination.Length > 0 ? Destination : Origin;
        var candidates = _network.Places.Where(p => p != current).ToList();
        Origin = current;
        Destination = candidates[_rng.Next(candidates.Count)];
        _route = _network.RouteBetween(Origin, Destination);
        _distanceMeters = 0;
    }

    private double PickCruise() => _profile.MinCruiseKmh + _rng.NextDouble() * (_profile.MaxCruiseKmh - _profile.MinCruiseKmh);

    private void UpdatePosition()
    {
        var p = _route.At(_distanceMeters);
        Latitude = p.Latitude;
        Longitude = p.Longitude;
    }
}
