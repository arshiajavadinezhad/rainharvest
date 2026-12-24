using RainHarvest.Api.Features.Alerts;
using RainHarvest.Api.Features.Auth;
using RainHarvest.Api.Features.Commands;
using RainHarvest.Api.Features.Devices;
using RainHarvest.Api.Features.Settings;
using RainHarvest.Api.Features.Telemetry;

namespace RainHarvest.Api.Features;

/// <summary>Services that feature slices share. Endpoints and MQTT handlers are discovered automatically.</summary>
public static class FeatureServices
{
    public static IServiceCollection AddFeatureServices(this IServiceCollection services)
    {
        services.AddScoped<DeviceTracker>();
        services.AddScoped<CredentialVerifier>();
        services.AddScoped<DeviceSettingsService>();
        services.AddScoped<CommandSender>();
        services.AddScoped<AlertService>();
        services.AddScoped<FlowAnomalyDetector>();
        services.AddHostedService<CommandTimeoutWorker>();
        return services;
    }
}
