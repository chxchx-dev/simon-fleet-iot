using Simon.Fleet.Simulator;

SimulatorOptions options;
Scenario scenario;
try
{
    options = SimulatorOptions.FromEnvironment(Environment.GetEnvironmentVariable);
    scenario = Scenario.Create(options.Scenario);
}
catch (Exception ex) when (ex is InvalidOperationException or ArgumentException or UriFormatException)
{
    Console.Error.WriteLine(ex.Message);
    return 2;
}

using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) => { e.Cancel = true; cts.Cancel(); };
using var sigterm = System.Runtime.InteropServices.PosixSignalRegistration.Create(System.Runtime.InteropServices.PosixSignal.SIGTERM, _ => cts.Cancel());

var network = RoadNetwork.Bogota();
var fleet = Enumerable.Range(0, options.Vehicles)
    .Select(i => new VehicleSim(i, network, options.Seed, scenario.ProfileFor(i), 35 + new Random(options.Seed + i).NextDouble() * 23))
    .ToList();
scenario.Prepare(fleet);

Console.WriteLine($"Escenario '{scenario.Name}': {scenario.Description}");
Console.WriteLine($"API {options.ApiUrl} · {options.Vehicles} vehículos · cada {options.IntervalSeconds:0.##} s · semilla {options.Seed}" + (options.MaxTicks > 0 ? $" · {options.MaxTicks} ticks" : ""));

using var client = new TelemetryClient(options.ApiUrl, options.DeviceKey);
if (!await client.WaitUntilReady(TimeSpan.FromSeconds(90), cts.Token))
{
    Console.Error.WriteLine(cts.IsCancellationRequested ? "Cancelado." : "La API no respondió en /health tras 90 s.");
    return cts.IsCancellationRequested ? 0 : 1;
}

var counts = new Dictionary<Outcome, int>();
var unexpected = 0;
var interval = TimeSpan.FromSeconds(options.IntervalSeconds);

for (var tick = 0; options.MaxTicks == 0 || tick < options.MaxTicks; tick++)
{
    var started = DateTimeOffset.UtcNow;
    foreach (var v in fleet) v.Step(options.IntervalSeconds, options.MotionScale);
    scenario.BeforeEmit(tick, fleet);
    foreach (var v in fleet)
    {
        foreach (var msg in scenario.Emit(tick, v, DateTimeOffset.UtcNow))
        {
            if (cts.IsCancellationRequested) break;
            var result = await client.Send(msg.Reading, cts.Token);
            counts[result.Outcome] = counts.GetValueOrDefault(result.Outcome) + 1;
            var ok = TelemetryClient.Matches(msg.Expect, result.Outcome);
            if (!ok) unexpected++;
            var r = msg.Reading;
            Console.WriteLine($"t={tick,-3} {r.DeviceId} {result.Outcome,-12} {r.FuelLiters,6:F2} L {r.Speed,5:F1} km/h {r.Temperature,5:F1} °C"
                + (result.Alert is { Length: > 0 } a && a != "none" ? $" alerta={a}" : "")
                + (msg.Note is null ? "" : $" [{msg.Note}]")
                + (ok ? "" : $" INESPERADO (esperado {msg.Expect}){(result.Detail is null ? "" : ": " + result.Detail)}"));
        }
    }
    if (cts.IsCancellationRequested) break;
    var wait = interval - (DateTimeOffset.UtcNow - started);
    if (wait > TimeSpan.Zero) { try { await Task.Delay(wait, cts.Token); } catch (OperationCanceledException) { break; } }
}

Console.WriteLine("Resumen: " + (counts.Count == 0 ? "sin envíos" : string.Join(", ", counts.OrderBy(c => c.Key).Select(c => $"{c.Key}={c.Value}"))) + $" · inesperados={unexpected}");
return unexpected == 0 ? 0 : 1;
