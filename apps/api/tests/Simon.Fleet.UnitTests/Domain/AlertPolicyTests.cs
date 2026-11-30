using Simon.Fleet.Domain;
using Xunit;
namespace Simon.Fleet.UnitTests.Domain;
public class AlertPolicyTests {
    [Theory]
    [InlineData(false, 59.9, false, AlertAction.Create)]
    [InlineData(false, 0.0, false, AlertAction.Create)]
    [InlineData(false, 60.0, false, AlertAction.None)]
    [InlineData(false, 120.0, false, AlertAction.None)]
    [InlineData(false, null, false, AlertAction.None)]
    [InlineData(true, 30.0, false, AlertAction.Update)]
    [InlineData(true, 62.0, false, AlertAction.None)]     // hysteresis band 60..65: stays active
    [InlineData(true, 64.99, false, AlertAction.None)]
    [InlineData(true, 65.0, false, AlertAction.Resolve)]
    [InlineData(true, 200.0, false, AlertAction.Resolve)]
    [InlineData(true, null, false, AlertAction.None)]     // no estimate: keep state
    [InlineData(true, null, true, AlertAction.Resolve)]   // refuel
    [InlineData(true, 20.0, true, AlertAction.Resolve)]   // refuel wins
    [InlineData(false, null, true, AlertAction.None)]
    public void Decide(bool active, double? minutes, bool refueled, AlertAction expected) => Assert.Equal(expected, AlertPolicy.Decide(active, minutes, refueled));
}
