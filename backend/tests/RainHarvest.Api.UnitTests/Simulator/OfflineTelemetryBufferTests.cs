using RainHarvest.Contracts;
using RainHarvest.DeviceSimulator;

namespace RainHarvest.Api.UnitTests.Simulator;

public sealed class OfflineTelemetryBufferTests
{
    [Fact]
    public void Keeps_samples_in_fifo_order_until_acknowledged()
    {
        var buffer = new OfflineTelemetryBuffer();
        Assert.True(buffer.TryEnqueue(Sample("first")));
        Assert.True(buffer.TryEnqueue(Sample("second")));

        Assert.True(buffer.TryPeek(out var current));
        Assert.Equal("first", current.MessageId);
        Assert.Equal(2, buffer.Count);

        Assert.True(buffer.Acknowledge());
        Assert.True(buffer.TryPeek(out current));
        Assert.Equal("second", current.MessageId);
        Assert.True(buffer.Acknowledge());
        Assert.False(buffer.TryPeek(out _));
        Assert.Equal(0, buffer.Count);
    }

    [Fact]
    public void Does_not_drop_old_samples_when_capacity_is_reached()
    {
        var buffer = new OfflineTelemetryBuffer(capacity: 1);
        Assert.True(buffer.TryEnqueue(Sample("first")));
        Assert.False(buffer.TryEnqueue(Sample("second")));
        Assert.True(buffer.TryPeek(out var current));
        Assert.Equal("first", current.MessageId);
    }

    private static TelemetryPayload Sample(string messageId) => new(
        50, 20, 5, 7, false, 40, 0, 0, -60, MessageId: messageId);
}
