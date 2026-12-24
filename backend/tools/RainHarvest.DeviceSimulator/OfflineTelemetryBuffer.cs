using RainHarvest.Contracts;

namespace RainHarvest.DeviceSimulator;

/// <summary>Bounded in-memory FIFO used to exercise the device recovery contract.</summary>
public sealed class OfflineTelemetryBuffer(int capacity = 512)
{
    private readonly Queue<TelemetryPayload> _items = new();

    public int Count => _items.Count;

    public bool TryEnqueue(TelemetryPayload sample)
    {
        ArgumentNullException.ThrowIfNull(sample);
        if (capacity < 1) throw new ArgumentOutOfRangeException(nameof(capacity));
        if (_items.Count >= capacity) return false;
        _items.Enqueue(sample);
        return true;
    }

    public bool TryPeek(out TelemetryPayload sample)
    {
        if (_items.TryPeek(out var next))
        {
            sample = next;
            return true;
        }

        sample = null!;
        return false;
    }

    /// <summary>Remove the head only after the publish task completed successfully.</summary>
    public bool Acknowledge()
    {
        if (_items.Count == 0) return false;
        _items.Dequeue();
        return true;
    }
}
