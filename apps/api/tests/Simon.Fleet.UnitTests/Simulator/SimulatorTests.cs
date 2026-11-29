using Simon.Fleet.Application;
using Simon.Fleet.Simulator;
using Xunit;

namespace Simon.Fleet.UnitTests.Simulator;

public class SimulatorTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 28, 15, 0, 0, TimeSpan.Zero);

    private static List<VehicleSim> Fleet(Scenario scenario, int count = 3, int seed = 42)
    {
        var network = RoadNetwork.Bogota();
        var fleet = Enumerable.Range(0, count).Select(i => new VehicleSim(i, network, seed, scenario.ProfileFor(i), 40)).ToList();
        scenario.Prepare(fleet);
        return fleet;
    }

    private static bool PassesApiValidation(Reading r) =>
        TelemetryValidation.Valid(new IngestRequest(r.EventId, r.DeviceId, r.RecordedAt, r.Latitude, r.Longitude, r.Speed, r.FuelLiters, r.Temperature), Now);

    [Fact]
    public void Route_clamps_at_both_ends_and_measures_its_length()
    {
        var route = RoadNetwork.Bogota().RouteBetween("Portal Norte", "Portal Sur");
        Assert.Equal(route.Start, route.At(-50));
        Assert.Equal(route.End, route.At(route.LengthMeters + 50));
        Assert.True(route.LengthMeters > 15_000);
    }

    [Fact]
    public void Routes_follow_street_geometry_between_exact_place_positions()
    {
        var net = RoadNetwork.Bogota();
        foreach (var (from, to) in new[] { ("Portal Norte", "Centro"), ("Aeropuerto El Dorado", "Portal Sur"), ("Usaquén", "Corferias") })
        {
            var route = net.RouteBetween(from, to);
            Assert.Equal(net.Location(from), route.Start);
            Assert.Equal(net.Location(to), route.End);
            // Streets are never shorter than the straight line, and a multi-road trip has many more vertices than places.
            Assert.True(route.LengthMeters >= Route.Haversine(net.Location(from), net.Location(to)));
        }
    }

    [Fact]
    public void Shortest_path_follows_the_avenues_and_rejects_unknown_places()
    {
        var net = RoadNetwork.Bogota();
        var path = net.Shortest("Portal Norte", "Centro");
        Assert.Equal("Portal Norte", path[0]);
        Assert.Equal("Centro", path[^1]);
        Assert.True(path.Count > 2);
        Assert.Throws<ArgumentException>(() => net.Shortest("Portal Norte", "Barranquilla"));
        Assert.All(net.Places, p => Assert.NotEmpty(net.Shortest("Centro", p)));
    }

    [Fact]
    public void Fleet_stays_inside_Bogota_and_chains_trips_between_different_places()
    {
        var v = Fleet(new NormalScenario())[0];
        var destinations = new HashSet<string> { v.Destination };
        for (var i = 0; i < 6_000; i++)
        {
            v.Step(3, 6);
            Assert.InRange(v.Latitude, 4.55, 4.78);
            Assert.InRange(v.Longitude, -74.20, -74.00);
            Assert.NotEqual(v.Origin, v.Destination);
            destinations.Add(v.Destination);
        }
        Assert.True(v.TripsCompleted >= 3);
        Assert.True(destinations.Count >= 3);
    }

    [Fact]
    public void Vehicle_trajectory_is_deterministic_for_a_seed()
    {
        var a = Fleet(new NormalScenario())[1];
        var b = Fleet(new NormalScenario())[1];
        for (var i = 0; i < 50; i++) { a.Step(3); b.Step(3); }
        Assert.Equal((a.Latitude, a.Longitude, a.FuelLiters, a.SpeedKmh), (b.Latitude, b.Longitude, b.FuelLiters, b.SpeedKmh));
        var other = Fleet(new NormalScenario(), seed: 7)[1];
        for (var i = 0; i < 50; i++) other.Step(3);
        Assert.NotEqual(a.Latitude, other.Latitude);
    }

    [Fact]
    public void Fuel_never_increases_by_itself_nor_goes_negative_and_readings_are_valid()
    {
        var v = Fleet(new NormalScenario())[0];
        var previous = v.FuelLiters;
        for (var i = 0; i < 2_000; i++)
        {
            v.Step(3);
            Assert.InRange(v.FuelLiters, 0, previous);
            Assert.InRange(v.SpeedKmh, 0, 300);
            previous = v.FuelLiters;
            if (i % 100 == 0) Assert.True(PassesApiValidation(Reading.From(v, Now)));
        }
    }

    [Fact]
    public void Empty_tank_stops_the_vehicle_and_it_moves_again_after_refuelling()
    {
        var vehicle = Fleet(new NormalScenario(), 1)[0];
        vehicle.SetFuel(0);
        for (var i = 0; i < 20; i++) vehicle.Step(3, 8);
        Assert.Equal(0, vehicle.FuelLiters);
        Assert.Equal(0, vehicle.SpeedKmh);
        var (lat, lon) = (vehicle.Latitude, vehicle.Longitude);
        for (var i = 0; i < 10; i++) vehicle.Step(3, 8);
        Assert.Equal((lat, lon), (vehicle.Latitude, vehicle.Longitude));

        vehicle.SetFuel(30);
        for (var i = 0; i < 40; i++) vehicle.Step(3, 8);
        Assert.True(vehicle.FuelLiters < 30);
    }

    [Fact]
    public void Fuel_consumption_grows_with_speed()
    {
        var slow = new VehicleSim(0, RoadNetwork.Bogota(), 1, new VehicleProfile(5, 5, 0, 1), 50);
        var fast = new VehicleSim(0, RoadNetwork.Bogota(), 1, new VehicleProfile(60, 60, 0, 1), 50);
        for (var i = 0; i < 100; i++) { slow.Step(3); fast.Step(3); }
        Assert.True(50 - fast.FuelLiters > 50 - slow.FuelLiters);
    }

    [Fact]
    public void Low_fuel_vehicle_has_autonomy_under_an_hour_at_its_cruising_consumption()
    {
        var scenario = new LowFuelScenario();
        var v = Fleet(scenario)[0];
        var before = v.FuelLiters;
        for (var i = 0; i < 100; i++) v.Step(3);
        var litersPerHour = (before - v.FuelLiters) / (100 * 3 / 3600.0);
        Assert.True(v.FuelLiters / litersPerHour * 60 < 60);
    }

    [Fact]
    public void Unknown_scenario_lists_the_available_ones()
    {
        var ex = Assert.Throws<ArgumentException>(() => Scenario.Create("nope"));
        Assert.Contains("low-fuel", ex.Message);
        foreach (var name in Scenario.Names) Assert.Equal(name, Scenario.Create(name).Name);
    }

    [Fact]
    public void Duplicate_resends_the_same_event_id_for_the_first_vehicle_only()
    {
        var s = new DuplicateScenario();
        var fleet = Fleet(s);
        var first = s.Emit(1, fleet[0], Now).ToList();
        Assert.Equal([Expect.Accepted, Expect.Duplicate], first.Select(m => m.Expect));
        Assert.Equal(first[0].Reading.EventId, first[1].Reading.EventId);
        Assert.Single(s.Emit(1, fleet[1], Now));
    }

    [Fact]
    public void Disconnected_vehicle_goes_silent_after_the_last_tick()
    {
        var s = new DisconnectedScenario();
        var fleet = Fleet(s);
        Assert.Single(s.Emit(DisconnectedScenario.LastTick, fleet[0], Now));
        Assert.Empty(s.Emit(DisconnectedScenario.LastTick + 1, fleet[0], Now));
        Assert.Single(s.Emit(DisconnectedScenario.LastTick + 1, fleet[1], Now));
    }

    [Fact]
    public void Out_of_order_sends_an_older_reading_that_is_still_valid()
    {
        var s = new OutOfOrderScenario();
        var v = Fleet(s)[0];
        Assert.Single(s.Emit(1, v, Now));
        var batch = s.Emit(OutOfOrderScenario.Every, v, Now).ToList();
        Assert.Equal([Expect.Accepted, Expect.Late], batch.Select(m => m.Expect));
        Assert.True(batch[1].Reading.RecordedAt < batch[0].Reading.RecordedAt);
        Assert.True(PassesApiValidation(batch[1].Reading));
        Assert.True(batch[1].Reading.FuelLiters <= VehicleSim.TankLiters);
    }

    [Fact]
    public void Recovery_buffers_while_offline_and_flushes_in_chronological_order()
    {
        var s = new RecoveryScenario();
        var v = Fleet(s)[0];
        var sent = new List<Outgoing>();
        for (var tick = 0; tick <= RecoveryScenario.OnlineAt + 2; tick++)
        {
            var now = Now.AddSeconds(tick * 3);
            var batch = s.Emit(tick, v, now).ToList();
            if (tick is >= RecoveryScenario.OfflineFrom and < RecoveryScenario.OnlineAt) Assert.Empty(batch);
            if (tick == RecoveryScenario.OnlineAt) Assert.Equal(RecoveryScenario.OnlineAt - RecoveryScenario.OfflineFrom + 1, batch.Count);
            sent.AddRange(batch);
        }
        Assert.Equal(sent.OrderBy(m => m.Reading.RecordedAt).Select(m => m.Reading.EventId), sent.Select(m => m.Reading.EventId));
        Assert.Equal(sent.Count, sent.Select(m => m.Reading.EventId).Distinct().Count());
        Assert.All(sent, m => Assert.Equal(Expect.Accepted, m.Expect));
    }

    [Fact]
    public void Invalid_messages_fail_the_api_validation_and_valid_ones_pass()
    {
        var s = new InvalidScenario();
        var v = Fleet(s)[0];
        var rejected = new List<Outgoing>();
        for (var tick = 1; tick <= InvalidScenario.Every * 4; tick++)
            foreach (var m in s.Emit(tick, v, Now))
                if (m.Expect == Expect.Rejected) rejected.Add(m); else Assert.True(PassesApiValidation(m.Reading));
        Assert.Equal(4, rejected.Count);
        Assert.Equal(4, rejected.Select(m => m.Note).Distinct().Count());
        // the tank-capacity case is checked by the ingestion service, not by the payload validator
        Assert.All(rejected.Where(m => m.Reading.FuelLiters <= VehicleSim.TankLiters), m => Assert.False(PassesApiValidation(m.Reading)));
    }

    [Fact]
    public void Refuel_raises_fuel_at_the_refuel_tick()
    {
        var s = new RefuelScenario();
        var fleet = Fleet(s);
        s.BeforeEmit(RefuelScenario.RefuelTick - 1, fleet);
        Assert.True(fleet[0].FuelLiters < 10);
        s.BeforeEmit(RefuelScenario.RefuelTick, fleet);
        Assert.Equal(55, fleet[0].FuelLiters);
    }

    [Fact]
    public void Options_require_the_device_key_and_validate_ranges()
    {
        Assert.Throws<InvalidOperationException>(() => SimulatorOptions.FromEnvironment(_ => null));
        var ok = SimulatorOptions.FromEnvironment(k => k == "DEVICE_API_KEY" ? "k" : null);
        Assert.Equal((8, 3d, "low-fuel"), (ok.Vehicles, ok.IntervalSeconds, ok.Scenario));
        Assert.Throws<InvalidOperationException>(() => SimulatorOptions.FromEnvironment(k => k switch { "DEVICE_API_KEY" => "k", "VEHICLES" => "0", _ => null }));
        Assert.Throws<InvalidOperationException>(() => SimulatorOptions.FromEnvironment(k => k switch { "DEVICE_API_KEY" => "k", "INTERVAL_SECONDS" => "abc", _ => null }));
    }
}
