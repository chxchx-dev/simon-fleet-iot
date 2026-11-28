namespace Simon.Fleet.Simulator;

public readonly record struct GeoPoint(double Latitude, double Longitude);

/// <summary>Open path of waypoints. Positions are interpolated by travelled distance (metres) and clamp at both ends.</summary>
public sealed class Route
{
    private readonly GeoPoint[] _points;
    private readonly double[] _cumulative; // metres from the first waypoint to each waypoint

    public Route(IReadOnlyList<GeoPoint> waypoints)
    {
        if (waypoints.Count < 2) throw new ArgumentException("A route needs at least two waypoints.", nameof(waypoints));
        _points = [.. waypoints];
        _cumulative = new double[_points.Length];
        for (var i = 1; i < _points.Length; i++) _cumulative[i] = _cumulative[i - 1] + Haversine(_points[i - 1], _points[i]);
        LengthMeters = _cumulative[^1];
    }

    public double LengthMeters { get; }
    public GeoPoint Start => _points[0];
    public GeoPoint End => _points[^1];

    public GeoPoint At(double meters)
    {
        var d = Math.Clamp(meters, 0, LengthMeters);
        var i = Array.BinarySearch(_cumulative, d);
        if (i < 0) i = ~i - 1;
        i = Math.Clamp(i, 0, _points.Length - 2);
        var span = _cumulative[i + 1] - _cumulative[i];
        var t = span <= 0 ? 0 : (d - _cumulative[i]) / span;
        return new GeoPoint(
            _points[i].Latitude + (_points[i + 1].Latitude - _points[i].Latitude) * t,
            _points[i].Longitude + (_points[i + 1].Longitude - _points[i].Longitude) * t);
    }

    public static double Haversine(GeoPoint a, GeoPoint b)
    {
        const double earthRadiusMeters = 6_371_000;
        static double Rad(double deg) => deg * Math.PI / 180;
        var dLat = Rad(b.Latitude - a.Latitude);
        var dLon = Rad(b.Longitude - a.Longitude);
        var h = Math.Sin(dLat / 2) * Math.Sin(dLat / 2)
              + Math.Cos(Rad(a.Latitude)) * Math.Cos(Rad(b.Latitude)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return 2 * earthRadiusMeters * Math.Asin(Math.Sqrt(h));
    }
}
