using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace RainHarvest.Api.Infrastructure.Auth;

/// <summary>
/// Slows down password guessing: at most <c>RateLimit:TokenPerMinute</c> login
/// attempts per client IP. Behind a reverse proxy the real client IP is only
/// known when <c>ASPNETCORE_FORWARDEDHEADERS_ENABLED=true</c>.
/// </summary>
public static class TokenRateLimit
{
    public const string Policy = "token";

    private static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    public static IServiceCollection AddTokenRateLimit(this IServiceCollection services, IConfiguration configuration) =>
        services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.OnRejected = (context, _) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);
                }

                return ValueTask.CompletedTask;
            };

            o.AddPolicy(Policy, http => RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = configuration.GetValue("RateLimit:TokenPerMinute", 10),
                    Window = Window,
                }));
        });
}
