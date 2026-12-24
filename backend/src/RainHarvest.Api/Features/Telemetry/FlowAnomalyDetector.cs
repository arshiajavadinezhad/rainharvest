using System.Globalization;
using Microsoft.EntityFrameworkCore;
using RainHarvest.Api.Domain;
using RainHarvest.Api.Features.Alerts;
using RainHarvest.Api.Infrastructure.Persistence;

namespace RainHarvest.Api.Features.Telemetry;

/// <summary>Compares recent flow readings with the latest reported pump and valve state.</summary>
public sealed class FlowAnomalyDetector(AppDbContext db, AlertService alerts)
{
    public async Task EvaluateAsync(Reading reading, CancellationToken cancellationToken)
    {
        var device = await db.Devices.AsNoTracking()
            .SingleOrDefaultAsync(d => d.Id == reading.DeviceId, cancellationToken);
        if (device is null)
        {
            return;
        }

        var recent = await db.Readings.AsNoTracking()
            .Where(r => r.DeviceId == reading.DeviceId && !r.IsRecovered && r.ReceivedAt <= reading.ReceivedAt)
            .OrderByDescending(r => r.ReceivedAt)
            .Take(FlowAnomalyPolicy.RequiredConsecutiveSamples)
            .ToListAsync(cancellationToken);

        switch (FlowAnomalyPolicy.Evaluate(device, recent))
        {
            case FlowAnomaly.UnexpectedFlow:
                await alerts.RaiseAsync(
                    reading.DeviceId,
                    AlertType.UnexpectedFlow,
                    $"Flow averaged {recent.Average(r => r.FlowLpm).ToString("0.00", CultureInfo.InvariantCulture)} L/min across three readings while the pump was off and the valve was closed. Possible unintended flow, siphoning, a stuck valve or sensor fault; inspect the measured pipe segment.",
                    cancellationToken);
                await alerts.ResolveAsync(reading.DeviceId, AlertType.PumpNoFlow, cancellationToken);
                break;

            case FlowAnomaly.PumpNoFlow:
                await alerts.RaiseAsync(
                    reading.DeviceId,
                    AlertType.PumpNoFlow,
                    $"The pump is reported on and the valve is open, but flow stayed below {FlowAnomalyPolicy.MinimumMeaningfulFlowLpm:0.0} L/min for three readings. Check the water supply, a blocked line, the pump and the flow sensor.",
                    cancellationToken);
                await alerts.ResolveAsync(reading.DeviceId, AlertType.UnexpectedFlow, cancellationToken);
                break;

            case FlowAnomaly.Normal:
                await alerts.ResolveAsync(reading.DeviceId, AlertType.UnexpectedFlow, cancellationToken);
                await alerts.ResolveAsync(reading.DeviceId, AlertType.PumpNoFlow, cancellationToken);
                break;

            case FlowAnomaly.InsufficientData:
            default:
                // Keep existing alerts open until enough live samples establish recovery.
                break;
        }
    }
}
