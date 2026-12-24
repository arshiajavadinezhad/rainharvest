using RainHarvest.Api.Domain;

namespace RainHarvest.Api.Features.Telemetry;

public enum FlowAnomaly
{
    InsufficientData,
    Normal,
    UnexpectedFlow,
    PumpNoFlow,
}

/// <summary>
/// Conservative flow checks. A single meter cannot prove or locate a leak:
/// unintended flow may also be siphoning, a stuck valve, plumbing behavior or sensor failure.
/// </summary>
public static class FlowAnomalyPolicy
{
    public const double MinimumMeaningfulFlowLpm = 0.5;
    public const int RequiredConsecutiveSamples = 3;
    private static readonly TimeSpan MaximumSampleGap = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan MaximumStateAge = TimeSpan.FromSeconds(90);

    public static FlowAnomaly Evaluate(Device device, IReadOnlyCollection<Reading> samples)
    {
        if (device.StateReportedAt is not { } stateAt)
        {
            return FlowAnomaly.InsufficientData;
        }

        var recent = samples.OrderBy(r => r.ReceivedAt)
            .TakeLast(RequiredConsecutiveSamples)
            .ToArray();

        if (recent.Length < RequiredConsecutiveSamples)
        {
            return FlowAnomaly.InsufficientData;
        }

        var newestAt = recent[^1].ReceivedAt;
        if (newestAt < stateAt || newestAt - stateAt > MaximumStateAge || recent.Any(r => r.ReceivedAt < stateAt))
        {
            return FlowAnomaly.InsufficientData;
        }

        for (var i = 1; i < recent.Length; i++)
        {
            if (recent[i].ReceivedAt - recent[i - 1].ReceivedAt > MaximumSampleGap)
            {
                return FlowAnomaly.InsufficientData;
            }
        }

        if (!device.PumpOn && !device.ValveOpen && recent.All(r => r.FlowLpm >= MinimumMeaningfulFlowLpm))
        {
            return FlowAnomaly.UnexpectedFlow;
        }

        if (device.PumpOn && device.ValveOpen && recent.All(r => r.FlowLpm < MinimumMeaningfulFlowLpm))
        {
            return FlowAnomaly.PumpNoFlow;
        }

        return FlowAnomaly.Normal;
    }
}
