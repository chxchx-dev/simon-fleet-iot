using Simon.Fleet.Domain;
namespace Simon.Fleet.Application;

public enum PushSubscriptionStatus { Registered, Revoked, InvalidToken }

/// <summary>Validates Expo installation tokens and delegates storage. Endpoint authorization enforces Admin for registration.</summary>
public sealed class PushSubscriptionService(IPushSubscriptionStore store, TimeProvider clock) {
    public async Task<PushSubscriptionStatus> Register(Guid userId, string? expoPushToken, CancellationToken ct) {
        if (userId == Guid.Empty || !IsExpoPushToken(expoPushToken)) return PushSubscriptionStatus.InvalidToken;
        await store.Register(userId, expoPushToken!, clock.GetUtcNow(), ct);
        return PushSubscriptionStatus.Registered;
    }

    public async Task<PushSubscriptionStatus> Revoke(string? expoPushToken, CancellationToken ct) {
        if (!IsExpoPushToken(expoPushToken)) return PushSubscriptionStatus.InvalidToken;
        await store.Revoke(expoPushToken!, ct);
        return PushSubscriptionStatus.Revoked;
    }

    public static bool IsExpoPushToken(string? token) {
        if (string.IsNullOrEmpty(token) || token.Length > 512 || token != token.Trim()) return false;
        var prefix = token.StartsWith("ExpoPushToken[", StringComparison.Ordinal) ? "ExpoPushToken["
            : token.StartsWith("ExponentPushToken[", StringComparison.Ordinal) ? "ExponentPushToken["
            : null;
        if (prefix is null || !token.EndsWith(']')) return false;
        var value = token.AsSpan(prefix.Length, token.Length - prefix.Length - 1);
        return value.Length >= 16 && value.IndexOfAnyExcept("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_".AsSpan()) < 0;
    }
}
