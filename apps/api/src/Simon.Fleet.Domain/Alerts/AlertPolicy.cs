namespace Simon.Fleet.Domain;
public enum AlertAction { None, Create, Update, Resolve }
/// <summary>Alert lifecycle with hysteresis: opens below 60 min, resolves at >= 65 min or after a refuel; between 60 and 65 min an active alert is left untouched.</summary>
public static class AlertPolicy {
    public static AlertAction Decide(bool hasActiveAlert, double? autonomyMinutes, bool refueled) {
        if (hasActiveAlert && refueled) return AlertAction.Resolve;
        if (FuelPrediction.ShouldAlert(autonomyMinutes)) return hasActiveAlert ? AlertAction.Update : AlertAction.Create;
        if (hasActiveAlert && autonomyMinutes >= FuelPrediction.ResolveAtMinutes) return AlertAction.Resolve;
        return AlertAction.None;
    }
}
