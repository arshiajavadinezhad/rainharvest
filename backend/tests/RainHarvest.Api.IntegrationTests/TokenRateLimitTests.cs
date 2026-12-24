using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using RainHarvest.Api.IntegrationTests.Infrastructure;

namespace RainHarvest.Api.IntegrationTests;

[Collection(ApiCollection.Name)]
public sealed class TokenRateLimitTests(ApiFixture fixture)
{
    [Fact]
    public async Task Login_attempts_are_limited_per_forwarded_client_ip()
    {
        var settings = new Dictionary<string, string?>
        {
            ["RateLimit:TokenPerMinute"] = "2",
            ["ForwardedHeaders_Enabled"] = "true", // ASPNETCORE_FORWARDEDHEADERS_ENABLED
        };
        await using var factory = fixture.Factory.WithWebHostBuilder(builder =>
        {
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(settings));
        });
        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.BadRequest, (await LoginAsync(client, "203.0.113.1")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await LoginAsync(client, "203.0.113.1")).StatusCode);

        var limited = await LoginAsync(client, "203.0.113.1");
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.NotNull(limited.Headers.RetryAfter);

        // Somebody else is not affected.
        Assert.Equal(HttpStatusCode.BadRequest, (await LoginAsync(client, "203.0.113.2")).StatusCode);
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient client, string ip)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["username"] = "nobody-here",
                ["password"] = "wrong-password",
            }),
        };
        request.Headers.Add("X-Forwarded-For", ip);
        return client.SendAsync(request);
    }
}
