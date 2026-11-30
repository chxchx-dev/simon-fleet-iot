using Microsoft.Extensions.Logging;
using System.Collections.Concurrent;
namespace Simon.Fleet.IntegrationTests.Support;
/// <summary>Collects every log entry (message, structured state and scopes) so tests can assert that secrets never reach the logs.</summary>
public sealed class CapturingLoggerProvider : ILoggerProvider {
    public ConcurrentQueue<string> Entries { get; } = new();
    public ILogger CreateLogger(string categoryName) => new Capture(this, categoryName);
    public void Dispose() { }
    private sealed class Capture(CapturingLoggerProvider owner, string category) : ILogger {
        private readonly AsyncLocal<List<string>> scopes = new();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull { (scopes.Value ??= []).Add(Flatten(state)); return null; }
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            => owner.Entries.Enqueue($"{logLevel} {category}: {formatter(state, exception)} | {Flatten(state)} | {string.Join(';', scopes.Value ?? [])} | {exception}");
        private static string Flatten<T>(T state) => state is IEnumerable<KeyValuePair<string, object?>> kv ? string.Join(',', kv.Select(p => $"{p.Key}={p.Value}")) : state?.ToString() ?? "";
    }
}
