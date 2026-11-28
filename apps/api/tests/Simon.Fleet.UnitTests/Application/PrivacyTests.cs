using Simon.Fleet.Application;
using Xunit;
namespace Simon.Fleet.UnitTests.Application;
public class PrivacyTests {
    [Fact] public void MaskSerial() => Assert.Equal("DEV-****-XC54", Privacy.Mask("DEV-8A92-XC54"));
    [Fact] public void MaskedSerialHidesMiddle() => Assert.DoesNotContain("8A92", Privacy.Mask("DEV-8A92-XC54"));
    [Fact] public void MaskShortSerial() => Assert.Equal("DEV-****", Privacy.Mask("AB12"));
}
