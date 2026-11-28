using Simon.Fleet.Infrastructure;
using Xunit;
namespace Simon.Fleet.UnitTests.Security;
public class PasswordHasherTests {
    [Fact] public void RoundTrip() { var hash = PasswordHasher.Hash("abc123"); Assert.True(PasswordHasher.Verify("abc123", hash)); Assert.False(PasswordHasher.Verify("wrong", hash)); }
    [Fact] public void SaltMakesHashesDiffer() => Assert.NotEqual(PasswordHasher.Hash("same"), PasswordHasher.Hash("same"));
    [Theory][InlineData("")][InlineData("nodot")][InlineData("a.b.c")][InlineData("!!!.???")][InlineData("AAAA.AAAA")]
    public void MalformedStoredHashIsRejected(string stored) => Assert.False(PasswordHasher.Verify("abc123", stored));
    [Fact] public void DummyHashIsWellFormedAndNeverMatchesGuess() {
        Assert.False(PasswordHasher.Verify("abc123", PasswordHasher.DummyHash));
        Assert.Equal(2, PasswordHasher.DummyHash.Split('.').Length);
    }
}
