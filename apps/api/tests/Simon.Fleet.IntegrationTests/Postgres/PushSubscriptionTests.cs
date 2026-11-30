using System.Net;
using System.Net.Http.Json;
using Simon.Fleet.Application;
using Simon.Fleet.Api;
using Simon.Fleet.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Simon.Fleet.IntegrationTests.Postgres;

public sealed class PushSubscriptionTests(PostgresFixture pg) : PostgresTestBase(pg) {
    private const string AdminToken = "ExpoPushToken[adminabcdefghijkl]";
    private const string OperatorToken = "ExpoPushToken[operatorabcdefg]";

    [Fact]
    public async Task RegistrationIsAdminOnlyIdempotentAndRevocableAcrossRoleChanges() {
        using var anon = Api.Client();
        using var admin = Api.Client(await Api.AdminToken());
        using var op = Api.Client(await Api.OperatorToken());

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.PostAsJsonAsync("/api/v1/push-subscriptions", new PushSubscriptionRequest(AdminToken))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await op.PostAsJsonAsync("/api/v1/push-subscriptions", new PushSubscriptionRequest(OperatorToken))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync("/api/v1/push-subscriptions", new PushSubscriptionRequest("bad-token"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsJsonAsync("/api/v1/push-subscriptions", new PushSubscriptionRequest(AdminToken))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsJsonAsync("/api/v1/push-subscriptions", new PushSubscriptionRequest(AdminToken))).StatusCode);

        var operatorUser = await Api.Json(op, "/api/v1/auth/me");
        var operatorId = operatorUser.GetProperty("userId").GetGuid();
        using (var scope = Api.Services.CreateScope()) {
            var store = scope.ServiceProvider.GetRequiredService<IPushSubscriptionStore>();
            await store.Register(operatorId, OperatorToken, DateTimeOffset.UtcNow, default);
            Assert.Equal(AdminToken, Assert.Single(await store.AdminTokens(default)));
        }

        using var revoke = new HttpRequestMessage(HttpMethod.Delete, "/api/v1/push-subscriptions/current") { Content = JsonContent.Create(new PushSubscriptionRequest(AdminToken)) };
        Assert.Equal(HttpStatusCode.NoContent, (await op.SendAsync(revoke)).StatusCode);
        using var verify = Api.Services.CreateScope();
        Assert.Empty(await verify.ServiceProvider.GetRequiredService<IPushSubscriptionStore>().AdminTokens(default));
    }
}
