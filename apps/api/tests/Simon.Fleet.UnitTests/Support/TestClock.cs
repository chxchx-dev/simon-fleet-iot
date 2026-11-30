namespace Simon.Fleet.UnitTests.Support;
public sealed class TestClock(DateTimeOffset? start = null) : TimeProvider {
    public DateTimeOffset Now { get; set; } = start ?? new DateTimeOffset(2026, 11, 28, 12, 0, 0, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => Now;
    public void Advance(TimeSpan by) => Now += by;
}
