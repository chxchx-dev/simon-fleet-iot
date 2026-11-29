using Microsoft.EntityFrameworkCore;
using Simon.Fleet.Application;
using Simon.Fleet.Domain;
namespace Simon.Fleet.Infrastructure;

/// <summary>PostgreSQL adapter for installation-scoped push token registration.</summary>
public sealed class PushSubscriptionStore(FleetDb db) : IPushSubscriptionStore {
    public Task Register(Guid userId, string expoPushToken, DateTimeOffset now, CancellationToken ct) => db.Database.ExecuteSqlInterpolatedAsync($"""
        INSERT INTO "PushSubscriptions" ("Id", "UserId", "ExpoPushToken", "RegisteredAt")
        VALUES ({Guid.NewGuid()}, {userId}, {expoPushToken}, {now})
        ON CONFLICT ("ExpoPushToken") DO UPDATE
        SET "UserId" = EXCLUDED."UserId", "RegisteredAt" = EXCLUDED."RegisteredAt"
        """, ct);

    public async Task Revoke(string expoPushToken, CancellationToken ct) =>
        await db.PushSubscriptions.Where(x => x.ExpoPushToken == expoPushToken).ExecuteDeleteAsync(ct);

    public async Task<IReadOnlyList<string>> AdminTokens(CancellationToken ct) => await (
        from subscription in db.PushSubscriptions.AsNoTracking()
        join user in db.Users.AsNoTracking() on subscription.UserId equals user.Id
        where user.Role == Roles.Admin || user.Role == Roles.SuperAdmin
        select subscription.ExpoPushToken).Distinct().ToListAsync(ct);
}
