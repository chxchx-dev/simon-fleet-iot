namespace Simon.Fleet.Simulator;

/// <summary>
/// Bogotá road network: named places joined by the main avenues (Autopista Norte, Carrera Séptima, Caracas, Calle 80,
/// Calle 26, Av. 68, Av. Américas, NQS, Autopista Sur). Each road carries real street geometry (see <see cref="BogotaRoadData"/>),
/// so vehicles follow streets instead of cutting across blocks. Vehicles chain trips between places along shortest paths.
/// </summary>
public sealed class RoadNetwork
{
    private readonly Dictionary<string, GeoPoint> _places;
    private readonly Dictionary<string, List<(string To, double Meters, GeoPoint[] Path)>> _edges = new();

    public RoadNetwork(IReadOnlyDictionary<string, GeoPoint> places, IEnumerable<(string From, string To, GeoPoint[] Path)> roads)
    {
        _places = new(places);
        foreach (var name in _places.Keys) _edges[name] = [];
        foreach (var (a, b, path) in roads)
        {
            if (!_places.ContainsKey(a) || !_places.ContainsKey(b)) throw new ArgumentException($"Unknown place in road {a}-{b}.");
            if (path.Length < 2) throw new ArgumentException($"Road {a}-{b} needs at least two points.");
            var d = new Route(path).LengthMeters;
            _edges[a].Add((b, d, path));
            _edges[b].Add((a, d, [.. path.Reverse()]));
        }
    }

    public IReadOnlyList<string> Places => [.. _places.Keys.Order(StringComparer.Ordinal)];
    public GeoPoint Location(string place) => _places[place];

    /// <summary>Shortest path (Dijkstra, by street distance) from one place to another; returns the ordered place names, both ends included.</summary>
    public IReadOnlyList<string> Shortest(string from, string to)
    {
        if (!_places.ContainsKey(from) || !_places.ContainsKey(to)) throw new ArgumentException("Unknown place.");
        var dist = _places.Keys.ToDictionary(k => k, _ => double.PositiveInfinity);
        var prev = new Dictionary<string, string>();
        var queue = new PriorityQueue<string, double>();
        dist[from] = 0;
        queue.Enqueue(from, 0);
        while (queue.TryDequeue(out var u, out var du))
        {
            if (du > dist[u]) continue;
            if (u == to) break;
            foreach (var (v, w, _) in _edges[u])
            {
                var alt = du + w;
                if (alt < dist[v]) { dist[v] = alt; prev[v] = u; queue.Enqueue(v, alt); }
            }
        }
        if (double.IsPositiveInfinity(dist[to])) throw new InvalidOperationException($"No road from {from} to {to}.");
        var path = new List<string> { to };
        while (path[^1] != from) path.Add(prev[path[^1]]);
        path.Reverse();
        return path;
    }

    /// <summary>Street-following route between two places: the geometries of the shortest path's roads, joined end to end.</summary>
    public Route RouteBetween(string from, string to)
    {
        var names = Shortest(from, to);
        var points = new List<GeoPoint> { _places[from] };
        for (var i = 0; i < names.Count - 1; i++)
        {
            var road = _edges[names[i]].First(e => e.To == names[i + 1]).Path;
            points.AddRange(road.Skip(1));
        }
        return new Route(points);
    }

    public static RoadNetwork Bogota() => new(BogotaRoadData.Places, BogotaRoadData.Roads);
}
