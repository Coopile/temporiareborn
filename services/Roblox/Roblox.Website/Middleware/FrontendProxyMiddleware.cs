using System.Net;
using System.Text;
using Microsoft.AspNetCore.Http.Extensions;
using Microsoft.Net.Http.Headers;
using Roblox.Logging;
using Roblox.Models.Sessions;
using Roblox.Models.Users;
using Roblox.Services;
using Roblox.Website.Lib;
using ServiceProvider = Microsoft.Extensions.DependencyInjection.ServiceProvider;

namespace Roblox.Website.Middleware;

public class FrontendProxyMiddleware
{
    private RequestDelegate _next;

    public FrontendProxyMiddleware(RequestDelegate next)
    {
        _next = next;
    }

    public static List<string> BypassUrls = new()
    {
        "/apisite/",
        "/swagger/",
        "/api/",
        "/api/economy-chat/",
        // Razor Files
        "/feeds/getuserfeed",
        "/auth/",
        "/membership/notapproved.aspx",
        // Razor Public
        "/unsecuredcontent/",
        // Razor - Internal
        "/internal/year",
        "/internal/updates",
        "/internal/clothingstealer",
        "/internal/age",
        "/internal/report-abuse",
        "/internal/membership",
        "/internal/apply",
        "/internal/invite",
        "/internal/dev",
        "/internal/faq",
        "/internal/donate",
        "/internal/place-update",
        "/internal/create-place",
        "/internal/migrate-to-application",
        "/internal/collectibles",
        "/internal/contest/first-contest",
        "/auth/notapproved",
        // Admin
        "/admin-api/api",
        "/admin",
        // Web
        "/thumbs/avatar.ashx",
        "/thumbs/avatar-headshot.ashx",
        "/thumbs/asset.ashx",
        "/images/thumbnails/",
        "/images/groups/",
        "/user-sponsorship/",
        "/users/inventory/list-json",
        "/users/favorites/list-json",
        "/userads/redirect",
        "/users/profile/robloxcollections-json",
        "/asset/toggle-profile",
        "/comments/get-json",
        "/comments/post",
        "/usercheck/show-tos",
        "/search/users/results",
        "/users/set-builders-club",
        // Web - Game
        "/game/get-join-script",
        "/game/placelauncher.ashx",
        "/placelauncher.ashx",
        "/game/join.ashx",
        "/game/validate-machine",
        "/game/validateticket.ashx",
        "/game/get-join-script-debug",
        "/games/getgameinstancesjson",
        "/develop/upload",
        // gs
        "/gs/activity",
        "/gs/ping",
        "/gs/delete",
        "/gs/shutdown",
        "/gs/players/report",
        "/gs/a",
        "/api/moderation/filtertext",
        // hubs
        "/chat",
        "/chat/negotiate",
    };

    private static HttpClient _httpClient { get; set; } = new(new HttpClientHandler()
    {
        AllowAutoRedirect = false,
    });

    // Render hosts the Next.js frontend separately from this .NET backend.
    // Keep localhost as the development default and route production traffic via FRONTEND_URL.
    private static readonly Uri _frontendBaseUri = CreateFrontendBaseUri();

    private static Uri CreateFrontendBaseUri()
    {
        var configuredUrl = Environment.GetEnvironmentVariable("FRONTEND_URL");
        if (string.IsNullOrWhiteSpace(configuredUrl))
            return new Uri("http://localhost:3000/");

        var normalizedUrl = configuredUrl.Trim().TrimEnd('/') + "/";
        if (!Uri.TryCreate(normalizedUrl, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            string.IsNullOrWhiteSpace(uri.Host) ||
            !string.IsNullOrEmpty(uri.UserInfo) ||
            !string.IsNullOrEmpty(uri.Query) ||
            !string.IsNullOrEmpty(uri.Fragment))
        {
            throw new InvalidOperationException("FRONTEND_URL must be an absolute http:// or https:// URL without credentials, query, or fragment.");
        }

        return new Uri(uri.GetLeftPart(UriPartial.Authority) + "/", UriKind.Absolute);
    }

    private async Task<HttpResponseMessage> ProxyRequestAsync(string url)
    {
        // Use a relative path so an incoming URL cannot replace the configured frontend host.
        var relativePath = (url ?? string.Empty).TrimStart('/');
        var target = new Uri(_frontendBaseUri, relativePath);
        if (target.Scheme != _frontendBaseUri.Scheme || target.Authority != _frontendBaseUri.Authority)
            throw new ArgumentException("Unsafe frontend proxy target: " + target);

        Console.WriteLine("[PROXY] {0}", target);
        return await _httpClient.GetAsync(target);
    }

    public async Task HandleProxyResult(string url, string? contentType, int statusCode, string? locationHeader, HttpContext ctx)
    {
        var frontendTimer = new MiddlewareTimer(ctx, "FProxy");
        ctx.Response.ContentType = contentType ?? "text/html";
        ctx.Response.StatusCode = statusCode;
        // required for redirects
        if (locationHeader != null)
        {
            ctx.Response.Headers["location"] = locationHeader;
        }
        // cache _next stuff
#if RELEASE
        if (url.StartsWith("/_next/") && statusCode == 200)
        {
            ctx.Response.Headers.CacheControl = new CacheControlHeaderValue()
            {
                MaxAge = TimeSpan.FromDays(30),
                Public = true,
            }.ToString();
        }
#endif
        // tell cloudflare to STOP CACHING 404 ERRORS ON NEW NEXTJS FILES!!!!!
        if (statusCode == 404 || (statusCode > 499 && statusCode < 599))
        {
            ctx.Response.Headers.CacheControl = new CacheControlHeaderValue()
            {
                MaxAge = TimeSpan.Zero,
                Public = true,
                NoCache = true,
                MustRevalidate = true,
            }.ToString();
        }
        frontendTimer.Stop();
    }

    private static Dictionary<string, Tuple<string,string,string,int>> pageCache { get; set; } = new();
    private static Mutex pageCacheMux { get; set; } = new();

    private Tuple<string,string,string,int>? GetPageFromCache(string url)
    {
        pageCacheMux.WaitOne();
        if (pageCache.ContainsKey(url))
        {
            var value = pageCache[url];
            pageCacheMux.ReleaseMutex();
            return value;
        }
        pageCacheMux.ReleaseMutex();

        return null;
    }

    public async Task InvokeAsync(HttpContext ctx)
    {
        var requestUrl = ctx.Request.GetEncodedPathAndQuery();
        foreach (var item in BypassUrls)
        {
            if (requestUrl.ToLower().StartsWith(item))
            {
                await _next(ctx);
                return;
            }
        }
#if RELEASE
        var cached = GetPageFromCache(requestUrl);
        if (cached != null)
        {
            ctx.Response.Headers.Add("x-cache-dbg", "f-2016; memv1;");
            await HandleProxyResult(requestUrl, cached.Item1, cached.Item4, cached.Item3, ctx);
            await ctx.Response.WriteAsync(cached.Item2);
            return;
        }
#endif
        var result = await ProxyRequestAsync(requestUrl);
        var str = await result.Content.ReadAsStreamAsync();
        // First, copy to memory
        var mem = new MemoryStream();
        await str.CopyToAsync(mem);
        mem.Position = 0;
        // Make a string
        var cacheStr = await new StreamReader(mem).ReadToEndAsync();
        mem.Position = 0;
        var contentType = result.Content.Headers.ContentType?.ToString();
        var locationHeader = result.Headers.Location?.ToString();
        // Only cache fingerprinted Next.js static assets. Never cache HTML:
        // server-rendered pages may contain live user/data state and must not be
        // pinned in this backend process until its next restart or deployment.
        var isVersionedStaticAsset = requestUrl.StartsWith("/_next/static/", StringComparison.OrdinalIgnoreCase);
        var isStaticAssetContent = contentType != null && (
                contentType.Contains("application/javascript", StringComparison.OrdinalIgnoreCase) ||
                contentType.Contains("text/css", StringComparison.OrdinalIgnoreCase));
        var cacheable = isVersionedStaticAsset && isStaticAssetContent && result.IsSuccessStatusCode;

        if (cacheable)
        {
            pageCacheMux.WaitOne();
            if (pageCache.Count < 1000)
            {
                pageCache[requestUrl] = new(contentType, cacheStr, locationHeader, 200);
            }
            else
            {
                Writer.Info(LogGroup.PerformanceDebugging, "2016 frontend page cache is full, not saving {0}", requestUrl);
            }
            pageCacheMux.ReleaseMutex();
        }
        await HandleProxyResult(requestUrl, contentType, (int)result.StatusCode, locationHeader, ctx);
        await mem.CopyToAsync(ctx.Response.BodyWriter.AsStream());

    }
}