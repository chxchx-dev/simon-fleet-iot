using Simon.Fleet.Domain;
using Simon.Fleet.Infrastructure;
using Simon.Fleet.Application;
using Xunit;
public class CriticalTests {
    private static TelemetryRecord At(double fuel,int minutes)=>new(){FuelLiters=fuel,RecordedAt=DateTimeOffset.UnixEpoch.AddMinutes(minutes)};
    [Fact] public void Predicts40Minutes()=>Assert.Equal(40,new FuelPrediction().Estimate(At(10,0),At(8,10))!.Value,6);
    [Theory][InlineData(59,true)][InlineData(60,false)][InlineData(61,false)] public void Threshold(double n,bool alert)=>Assert.Equal(alert,FuelPrediction.ShouldAlert(n));
    [Fact] public void NoEstimateForRefuel()=>Assert.Null(new FuelPrediction().Estimate(At(10,0),At(20,10)));
    [Fact] public void NoEstimateForZeroConsumption()=>Assert.Null(new FuelPrediction().Estimate(At(10,0),At(10,10)));
    [Fact] public void NoEstimateForOutOfOrder()=>Assert.Null(new FuelPrediction().Estimate(At(10,10),At(8,0)));
    [Fact] public void NoEstimateWithoutHistory()=>Assert.Null(new FuelPrediction().Estimate(null,At(8,0)));
    [Fact] public void MaskSerial()=>Assert.Equal("DEV-****-XC54",Privacy.Mask("DEV-8A92-XC54"));
    private sealed class Clock:TimeProvider { public DateTimeOffset Now=DateTimeOffset.UnixEpoch; public override DateTimeOffset GetUtcNow()=>Now; }
    [Fact] public void JwtValidExpiredTampered(){
      var clock=new Clock(); var jwt=new ManualJwt(new string('x',32),clock);
      var token=jwt.Issue(new User{Id=Guid.NewGuid(),Role="Admin"});
      Assert.True(jwt.Validate(token)!.IsInRole("Admin"));
      var parts=token.Split('.'); parts[2]=(parts[2][0]=='a'?"b":"a")+parts[2][1..];
      Assert.Null(jwt.Validate(string.Join('.',parts))); Assert.Null(jwt.Validate("abc.def.ghi"));
      clock.Now=clock.Now.AddHours(1); Assert.Null(jwt.Validate(token));
    }
    [Fact] public void PasswordRoundTrip(){var hash=PasswordHasher.Hash("abc123");Assert.True(PasswordHasher.Verify("abc123",hash));Assert.False(PasswordHasher.Verify("wrong",hash));}
}
