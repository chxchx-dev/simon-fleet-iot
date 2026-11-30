using Simon.Fleet.Application;
using Xunit;

namespace Simon.Fleet.UnitTests.Application;

public sealed class PushSubscriptionServiceTests {
    private const string Token = "ExpoPushToken[abcdefghijklmnop]";

    private sealed class Store : IPushSubscriptionStore {
        public List<(Guid UserId, string Token)> Registered { get; } = [];
        public List<string> Revoked { get; } = [];
        public Task Register(Guid userId, string expoPushToken, DateTimeOffset now, CancellationToken ct) {
            Registered.Add((userId, expoPushToken));
            return Task.CompletedTask;
        }
        public Task Revoke(string expoPushToken, CancellationToken ct) { Revoked.Add(expoPushToken); return Task.CompletedTask; }
        public Task<IReadOnlyList<string>> AdminTokens(CancellationToken ct) => Task.FromResult<IReadOnlyList<string>>([]);
    }

    [Theory]
    [InlineData("ExpoPushToken[abcdefghijklmnop]")]
    [InlineData("ExponentPushToken[abcdefghijklmnop]")]
    public void AcceptsExpoTokenFormats(string token) => Assert.True(PushSubscriptionService.IsExpoPushToken(token));

    [Theory]
    [InlineData("")]
    [InlineData("ExpoPushToken[short]")]
    [InlineData("ExpoPushToken[has whitespace here]")]
    [InlineData("ExponentPushToken[abcdefghijklmnop")]
    [InlineData("not-a-push-token")]
    public void RejectsMalformedTokens(string token) => Assert.False(PushSubscriptionService.IsExpoPushToken(token));

    [Fact]
    public async Task InvalidRegistrationNeverReachesStorage() {
        var store = new Store();
        var service = new PushSubscriptionService(store, TimeProvider.System);
        var result = await service.Register(Guid.NewGuid(), "not-a-push-token", default);
        Assert.Equal(PushSubscriptionStatus.InvalidToken, result);
        Assert.Empty(store.Registered);
    }

    [Fact]
    public async Task ValidRegistrationUsesTheAuthenticatedUserAndCanBeRevoked() {
        var store = new Store();
        var service = new PushSubscriptionService(store, TimeProvider.System);
        var userId = Guid.NewGuid();
        Assert.Equal(PushSubscriptionStatus.Registered, await service.Register(userId, Token, default));
        Assert.Equal((userId, Token), Assert.Single(store.Registered));
        Assert.Equal(PushSubscriptionStatus.Revoked, await service.Revoke(Token, default));
        Assert.Equal(Token, Assert.Single(store.Revoked));
    }
}
