using System.Net;
using System.Net.Http.Json;

namespace Simon.Fleet.Simulator;

public enum Outcome { Accepted, Late, Duplicate, Rejected, UnknownDevice, Unauthorized, Halted, Error }

public sealed record SendResult(Outcome Outcome, string? Alert, string? Detail);

/// <summary>Posts readings to the ingestion endpoint and classifies the answer.</summary>
public sealed class TelemetryClient : IDisposable
{
    private sealed record IngestBody(string? Status, Guid? VehicleId, string? Alert, bool Late);

    private readonly HttpClient _http;

    public TelemetryClient(Uri apiUrl, string deviceKey)
    {
        _http = new HttpClient { BaseAddress = apiUrl, Timeout = TimeSpan.FromSeconds(10) };
        _http.DefaultRequestHeaders.Add("X-Device-Key", deviceKey);
    }

    /// <summary>Waits until /health answers, so the simulator can start together with the API.</summary>
    public async Task<bool> WaitUntilReady(TimeSpan timeout, CancellationToken ct)
    {
        var deadline = DateTimeOffset.UtcNow + timeout;
        while (!ct.IsCancellationRequested)
        {
            try { using var r = await _http.GetAsync("/health", ct); if (r.IsSuccessStatusCode) return true; }
            catch (HttpRequestException) { }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested) { }
            if (DateTimeOffset.UtcNow >= deadline) return false;
            await Task.Delay(1000, ct).ConfigureAwait(false);
        }
        return false;
    }

    public async Task<SendResult> Send(Reading reading, CancellationToken ct)
    {
        try
        {
            using var response = await _http.PostAsJsonAsync("/api/v1/telemetry", reading, ct);
            switch (response.StatusCode)
            {
                case HttpStatusCode.OK:
                    var body = await response.Content.ReadFromJsonAsync<IngestBody>(ct);
                    if (body is null) return new SendResult(Outcome.Error, null, "empty body");
                    var outcome = body.Status == "duplicate" ? Outcome.Duplicate : body.Late ? Outcome.Late : Outcome.Accepted;
                    return new SendResult(outcome, body.Alert, null);
                case HttpStatusCode.BadRequest: return new SendResult(Outcome.Rejected, null, await response.Content.ReadAsStringAsync(ct));
                case HttpStatusCode.NotFound: return new SendResult(Outcome.UnknownDevice, null, null);
                case HttpStatusCode.Unauthorized: return new SendResult(Outcome.Unauthorized, null, null);
                case HttpStatusCode.Conflict: return new SendResult(Outcome.Halted, null, "vehicle halted by an open incident");
                default: return new SendResult(Outcome.Error, null, $"HTTP {(int)response.StatusCode}");
            }
        }
        catch (HttpRequestException ex) { return new SendResult(Outcome.Error, null, ex.Message); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { return new SendResult(Outcome.Error, null, "timeout"); }
    }

    public static bool Matches(Expect expected, Outcome actual) => (expected, actual) switch
    {
        (Expect.Accepted, Outcome.Accepted) => true,
        (Expect.Late, Outcome.Late) => true,
        (Expect.Duplicate, Outcome.Duplicate) => true,
        (Expect.Rejected, Outcome.Rejected) => true,
        _ => false,
    };

    public void Dispose() => _http.Dispose();
}
