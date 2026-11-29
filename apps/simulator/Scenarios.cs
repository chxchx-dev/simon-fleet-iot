namespace Simon.Fleet.Simulator;

/// <summary>Device payload, same field names as the ingestion contract (km/h, litres, Celsius, UTC).</summary>
public sealed record Reading(Guid EventId, string DeviceId, DateTimeOffset RecordedAt, double Latitude, double Longitude, double Speed, double FuelLiters, double Temperature)
{
    public static Reading From(VehicleSim v, DateTimeOffset now) => new(
        Guid.NewGuid(), v.DeviceId, now, Math.Round(v.Latitude, 6), Math.Round(v.Longitude, 6),
        Math.Round(v.SpeedKmh, 1), Math.Round(v.FuelLiters, 3), Math.Round(v.TemperatureCelsius, 1));
}

/// <summary>What the API is expected to answer for a message; a mismatch is reported by the runner.</summary>
public enum Expect { Accepted, Late, Duplicate, Rejected }

public sealed record Outgoing(Reading Reading, Expect Expect, string? Note = null);

/// <summary>A reproducible situation for the demo or the smoke run. The first vehicle (index 0) is the protagonist.</summary>
public abstract class Scenario
{
    public abstract string Name { get; }
    public virtual string Description => Name;

    /// <summary>Driving profile of each vehicle.</summary>
    public virtual VehicleProfile ProfileFor(int index) => VehicleProfile.City;
    /// <summary>Initial state of the fleet.</summary>
    public virtual void Prepare(IReadOnlyList<VehicleSim> fleet) { }
    /// <summary>Runs after every vehicle moved and before readings are produced.</summary>
    public virtual void BeforeEmit(int tick, IReadOnlyList<VehicleSim> fleet) { }
    public virtual IEnumerable<Outgoing> Emit(int tick, VehicleSim vehicle, DateTimeOffset now)
    {
        yield return new Outgoing(Reading.From(vehicle, now), Expect.Accepted);
    }

    public static IReadOnlyList<string> Names => [.. Catalog.Keys];

    private static readonly Dictionary<string, Func<Scenario>> Catalog = new(StringComparer.OrdinalIgnoreCase)
    {
        ["normal"] = () => new NormalScenario(),
        ["low-fuel"] = () => new LowFuelScenario(),
        ["refuel"] = () => new RefuelScenario(),
        ["duplicate"] = () => new DuplicateScenario(),
        ["disconnected"] = () => new DisconnectedScenario(),
        ["out-of-order"] = () => new OutOfOrderScenario(),
        ["recovery"] = () => new RecoveryScenario(),
        ["invalid"] = () => new InvalidScenario(),
    };

    public static Scenario Create(string name) =>
        Catalog.TryGetValue(name, out var factory)
            ? factory()
            : throw new ArgumentException($"Unknown scenario '{name}'. Available: {string.Join(", ", Names)}.");

    /// <summary>Vehicle 0 drives non-stop with little fuel: its autonomy stays well under 60 minutes.</summary>
    internal static void MakeLowFuel(IReadOnlyList<VehicleSim> fleet, double liters = 6)
    {
        if (fleet.Count > 0) fleet[0].SetFuel(liters);
    }
}

public sealed class NormalScenario : Scenario
{
    public override string Name => "normal";
    public override string Description => "Flota circulando con consumo normal; sin alertas.";
}

public class LowFuelScenario : Scenario
{
    public override string Name => "low-fuel";
    public override string Description => "El vehículo 1 circula con poco combustible: autonomía < 60 min y alerta.";
    public override void Prepare(IReadOnlyList<VehicleSim> fleet) => MakeLowFuel(fleet);
    /// <summary>Vehicle 0 never stops, so its low autonomy does not flap whenever it waits at a light.</summary>
    public override VehicleProfile ProfileFor(int index) => index == 0 ? VehicleProfile.Heavy : VehicleProfile.City;
}

public sealed class RefuelScenario : LowFuelScenario
{
    public const int RefuelTick = 8;
    public override string Name => "refuel";
    public override string Description => $"Alerta de poco combustible y recarga en el tick {RefuelTick}: la alerta se resuelve.";
    public override void BeforeEmit(int tick, IReadOnlyList<VehicleSim> fleet)
    {
        if (tick == RefuelTick && fleet.Count > 0) fleet[0].SetFuel(55);
    }
}

public sealed class DuplicateScenario : Scenario
{
    public override string Name => "duplicate";
    public override string Description => "El vehículo 1 reenvía cada lectura con el mismo eventId: la segunda es idempotente.";
    public override IEnumerable<Outgoing> Emit(int tick, VehicleSim vehicle, DateTimeOffset now)
    {
        var reading = Reading.From(vehicle, now);
        yield return new Outgoing(reading, Expect.Accepted);
        if (vehicle.Index == 0) yield return new Outgoing(reading, Expect.Duplicate, "reintento");
    }
}

public sealed class DisconnectedScenario : Scenario
{
    public const int LastTick = 2;
    public override string Name => "disconnected";
    public override string Description => $"El vehículo 1 deja de reportar tras el tick {LastTick}: debe verse como dato obsoleto.";
    public override IEnumerable<Outgoing> Emit(int tick, VehicleSim vehicle, DateTimeOffset now)
    {
        if (vehicle.Index == 0 && tick > LastTick) yield break;
        yield return new Outgoing(Reading.From(vehicle, now), Expect.Accepted);
    }
}

public sealed class OutOfOrderScenario : Scenario
{
    public const int Every = 4;
    public const int StaleMinutes = 20;
    public override string Name => "out-of-order";
    public override string Description => $"Cada {Every} ticks el vehículo 1 envía además una lectura de hace {StaleMinutes} min: se guarda pero no mueve el estado.";
    public override IEnumerable<Outgoing> Emit(int tick, VehicleSim vehicle, DateTimeOffset now)
    {
        yield return new Outgoing(Reading.From(vehicle, now), Expect.Accepted);
        if (vehicle.Index == 0 && tick > 0 && tick % Every == 0)
            yield return new Outgoing(Reading.From(vehicle, now.AddMinutes(-StaleMinutes)) with { FuelLiters = Math.Min(VehicleSim.TankLiters, vehicle.FuelLiters + 3) }, Expect.Late, "lectura tardía");
    }
}

public sealed class RecoveryScenario : Scenario
{
    public const int OfflineFrom = 4;
    public const int OnlineAt = 10;
    private readonly List<Reading> _buffer = [];
    public override string Name => "recovery";
    public override string Description => $"El vehículo 1 pierde conexión entre los ticks {OfflineFrom} y {OnlineAt - 1}, guarda las lecturas y las reenvía en orden al reconectar.";
    public override IEnumerable<Outgoing> Emit(int tick, VehicleSim vehicle, DateTimeOffset now)
    {
        var reading = Reading.From(vehicle, now);
        if (vehicle.Index != 0) { yield return new Outgoing(reading, Expect.Accepted); yield break; }
        if (tick >= OfflineFrom && tick < OnlineAt) { _buffer.Add(reading); yield break; }
        foreach (var buffered in _buffer) yield return new Outgoing(buffered, Expect.Accepted, "reenvío tras reconexión");
        _buffer.Clear();
        yield return new Outgoing(reading, Expect.Accepted);
    }
}

public sealed class InvalidScenario : Scenario
{
    public const int Every = 3;
    public override string Name => "invalid";
    public override string Description => $"Cada {Every} ticks el vehículo 1 envía una lectura inválida (velocidad negativa, futuro, tanque excedido, latitud fuera de rango): la API las rechaza.";
    public override IEnumerable<Outgoing> Emit(int tick, VehicleSim vehicle, DateTimeOffset now)
    {
        var good = Reading.From(vehicle, now);
        yield return new Outgoing(good, Expect.Accepted);
        if (vehicle.Index != 0 || tick == 0 || tick % Every != 0) yield break;
        var (bad, why) = (tick / Every % 4) switch
        {
            0 => (good with { Speed = -5 }, "velocidad negativa"),
            1 => (good with { RecordedAt = now.AddHours(1) }, "marca de tiempo en el futuro"),
            2 => (good with { FuelLiters = VehicleSim.TankLiters + 40 }, "combustible sobre la capacidad del tanque"),
            _ => (good with { Latitude = 123 }, "latitud fuera de rango"),
        };
        yield return new Outgoing(bad with { EventId = Guid.NewGuid() }, Expect.Rejected, why);
    }
}
