using RainHarvest.Api.Domain;
using RainHarvest.Api.Features.Telemetry;

namespace RainHarvest.Api.UnitTests.Telemetry;

public sealed class FlowAnomalyPolicyTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 24, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Detects_unexpected_flow_after_three_samples_with_pump_off_and_valve_closed()
    {
        var device = MakeDevice(pumpOn: false, valveOpen: false);
        Assert.Equal(FlowAnomaly.UnexpectedFlow, FlowAnomalyPolicy.Evaluate(device, Samples(1.2, 1.1, 1.3)));
    }

    [Fact]
    public void Detects_running_pump_without_flow_after_three_samples()
    {
        var device = MakeDevice(pumpOn: true, valveOpen: true);
        Assert.Equal(FlowAnomaly.PumpNoFlow, FlowAnomalyPolicy.Evaluate(device, Samples(0, 0.1, 0.2)));
    }

    [Fact]
    public void Ignores_a_single_high_flow_spike()
    {
        var device = MakeDevice(pumpOn: false, valveOpen: false);
        Assert.Equal(FlowAnomaly.Normal, FlowAnomalyPolicy.Evaluate(device, Samples(1.2, 0, 0)));
    }

    [Fact]
    public void Requires_closed_valve_before_flagging_unexpected_flow()
    {
        var device = MakeDevice(pumpOn: false, valveOpen: true);
        Assert.Equal(FlowAnomaly.Normal, FlowAnomalyPolicy.Evaluate(device, Samples(1.2, 1.1, 1.3)));
    }

    [Fact]
    public void Ignores_samples_older_than_the_reported_actuator_state()
    {
        var device = MakeDevice(pumpOn: false, valveOpen: false);
        device.StateReportedAt = Start.AddSeconds(6);
        Assert.Equal(FlowAnomaly.InsufficientData, FlowAnomalyPolicy.Evaluate(device, Samples(1.2, 1.1, 1.3)));
    }

    [Fact]
    public void Recovered_samples_are_excluded_by_the_caller()
    {
        var device = MakeDevice(pumpOn: false, valveOpen: false);
        var recovered = Samples(1.2, 1.1, 1.3)
            .Select(r => new Reading
            {
                DeviceId = r.DeviceId,
                ReceivedAt = r.ReceivedAt,
                FlowLpm = r.FlowLpm,
                IsRecovered = true,
            })
            .ToArray();

        Assert.Equal(FlowAnomaly.InsufficientData,
            FlowAnomalyPolicy.Evaluate(device, recovered.Where(r => !r.IsRecovered).ToArray()));
    }

    [Fact]
    public void Ignores_a_gap_larger_than_the_sample_window()
    {
        var device = MakeDevice(pumpOn: false, valveOpen: false);
        var samples = new[]
        {
            MakeReading(5, 1.2),
            MakeReading(10, 1.1),
            MakeReading(50, 1.3),
        };
        Assert.Equal(FlowAnomaly.InsufficientData, FlowAnomalyPolicy.Evaluate(device, samples));
    }

    private static Device MakeDevice(bool pumpOn, bool valveOpen) => new()
    {
        Id = "node1",
        Name = "node1",
        PumpOn = pumpOn,
        ValveOpen = valveOpen,
        StateReportedAt = Start,
    };

    private static Reading[] Samples(double first, double second, double third) =>
    [
        MakeReading(5, first),
        MakeReading(10, second),
        MakeReading(15, third),
    ];

    private static Reading MakeReading(int seconds, double flow) => new()
    {
        DeviceId = "node1",
        ReceivedAt = Start.AddSeconds(seconds),
        FlowLpm = flow,
    };
}
