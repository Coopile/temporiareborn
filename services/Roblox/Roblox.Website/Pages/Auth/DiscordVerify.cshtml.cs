using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Roblox.Website.Pages.Auth;

public class DiscordVerify : RobloxPageModel
{
    private const string StateCookie = "temporia_discord_state";
    private const string ProofCookie = "temporia_discord_verified";
    private static readonly HttpClient Client = new();
    private readonly IConfiguration _configuration;
    private readonly IDataProtector _proofProtector;

    public DiscordVerify(IConfiguration configuration, IDataProtectionProvider dataProtectionProvider)
    {
        _configuration = configuration;
        _proofProtector = dataProtectionProvider.CreateProtector("Temporia.Discord.Signup.v1");
    }

    public string? ErrorMessage { get; set; }

    private string? ClientId => _configuration["Discord:ClientId"];
    private string? ClientSecret => _configuration["Discord:ClientSecret"];
    private string? GuildId => _configuration["Discord:GuildId"];
    private string? BotToken => _configuration["Discord:BotToken"];

    private bool IsSecureRequest =>
        Request.IsHttps || string.Equals(Request.Headers["X-Forwarded-Proto"].ToString(), "https", StringComparison.OrdinalIgnoreCase);

    private string RedirectUri
    {
        get
        {
            var configured = _configuration["Discord:RedirectUri"];
            if (!string.IsNullOrWhiteSpace(configured)) return configured;
            var baseUrl = (_configuration["BaseUrl"] ?? "").TrimEnd('/');
            if (!string.IsNullOrWhiteSpace(baseUrl)) return baseUrl + "/auth/discord/callback";
            return $"{Request.Scheme}://{Request.Host}/auth/discord/callback";
        }
    }

    public async Task<IActionResult> OnGetAsync(string? code, string? state, string? error)
    {
        if (!Request.Path.Value!.EndsWith("/callback", StringComparison.OrdinalIgnoreCase))
            return BeginVerification();

        return await CompleteVerification(code, state, error);
    }

    private IActionResult BeginVerification()
    {
        if (string.IsNullOrWhiteSpace(ClientId) || string.IsNullOrWhiteSpace(ClientSecret))
            return Fail("Discord verification is not configured.");

        var state = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');

        Response.Cookies.Append(StateCookie, state, new CookieOptions
        {
            HttpOnly = true,
            Secure = IsSecureRequest,
            SameSite = SameSiteMode.Lax,
            Path = "/auth/discord",
            MaxAge = TimeSpan.FromMinutes(10),
            IsEssential = true
        });

        var authorizeUrl = "https://discord.com/oauth2/authorize" +
            "?client_id=" + Uri.EscapeDataString(ClientId!) +
            "&redirect_uri=" + Uri.EscapeDataString(RedirectUri) +
            "&response_type=code&scope=" + Uri.EscapeDataString("identify email") +
            "&state=" + Uri.EscapeDataString(state);

        return Redirect(authorizeUrl);
    }

    private async Task<IActionResult> CompleteVerification(string? code, string? state, string? error)
    {
        if (!string.IsNullOrWhiteSpace(error))
        {
            Response.Cookies.Delete(StateCookie, new CookieOptions { Path = "/auth/discord", Secure = IsSecureRequest, HttpOnly = true });
            return Redirect("/auth/signup?discordError=denied");
        }

        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(state) ||
            !Request.Cookies.TryGetValue(StateCookie, out var savedState) ||
            string.IsNullOrWhiteSpace(savedState))
        {
            Response.Cookies.Delete(StateCookie, new CookieOptions { Path = "/auth/discord", Secure = IsSecureRequest, HttpOnly = true });
            return Redirect("/auth/signup?discordError=state");
        }

        var suppliedBytes = Encoding.UTF8.GetBytes(state);
        var savedBytes = Encoding.UTF8.GetBytes(savedState);
        if (suppliedBytes.Length != savedBytes.Length ||
            !CryptographicOperations.FixedTimeEquals(suppliedBytes, savedBytes))
        {
            Response.Cookies.Delete(StateCookie, new CookieOptions { Path = "/auth/discord", Secure = IsSecureRequest, HttpOnly = true });
            return Redirect("/auth/signup?discordError=state");
        }

        Response.Cookies.Delete(StateCookie, new CookieOptions { Path = "/auth/discord", Secure = IsSecureRequest, HttpOnly = true });

        try
        {
            using var tokenResponse = await Client.PostAsync(
                "https://discord.com/api/v10/oauth2/token",
                new FormUrlEncodedContent(new Dictionary<string, string>
                {
                    ["client_id"] = ClientId!,
                    ["client_secret"] = ClientSecret!,
                    ["grant_type"] = "authorization_code",
                    ["code"] = code,
                    ["redirect_uri"] = RedirectUri
                }));

            if (!tokenResponse.IsSuccessStatusCode)
                return Redirect("/auth/signup?discordError=oauth");

            using var tokenJson = JsonDocument.Parse(await tokenResponse.Content.ReadAsStringAsync());
            if (!tokenJson.RootElement.TryGetProperty("access_token", out var accessTokenElement))
                return Redirect("/auth/signup?discordError=oauth");

            var accessToken = accessTokenElement.GetString();
            if (string.IsNullOrWhiteSpace(accessToken))
                return Redirect("/auth/signup?discordError=oauth");

            using var userRequest = new HttpRequestMessage(HttpMethod.Get, "https://discord.com/api/v10/users/@me");
            userRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            using var userResponse = await Client.SendAsync(userRequest);
            if (!userResponse.IsSuccessStatusCode)
                return Redirect("/auth/signup?discordError=oauth");

            using var userJson = JsonDocument.Parse(await userResponse.Content.ReadAsStringAsync());
            var root = userJson.RootElement;
            var userId = root.TryGetProperty("id", out var idElement) ? idElement.GetString() : null;
            var username = root.TryGetProperty("global_name", out var globalNameElement) &&
                           globalNameElement.ValueKind == JsonValueKind.String
                ? globalNameElement.GetString()
                : null;
            if (string.IsNullOrWhiteSpace(username) &&
                root.TryGetProperty("username", out var usernameElement))
                username = usernameElement.GetString();

            var emailVerified = root.TryGetProperty("verified", out var verifiedElement) &&
                                verifiedElement.ValueKind == JsonValueKind.True;
            var email = root.TryGetProperty("email", out var emailElement) ? emailElement.GetString() : null;
            if (string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(username) ||
                !emailVerified || string.IsNullOrWhiteSpace(email))
            {
                return Redirect("/auth/signup?discordError=email");
            }

            if (!string.IsNullOrWhiteSpace(GuildId) || !string.IsNullOrWhiteSpace(BotToken))
            {
                if (string.IsNullOrWhiteSpace(GuildId) || string.IsNullOrWhiteSpace(BotToken))
                    return Redirect("/auth/signup?discordError=guild_config");

                using var memberRequest = new HttpRequestMessage(
                    HttpMethod.Get,
                    "https://discord.com/api/v10/guilds/" + Uri.EscapeDataString(GuildId) +
                    "/members/" + Uri.EscapeDataString(userId));
                memberRequest.Headers.Authorization = new AuthenticationHeaderValue("Bot", BotToken);
                using var memberResponse = await Client.SendAsync(memberRequest);
                if (memberResponse.StatusCode == System.Net.HttpStatusCode.NotFound)
                    return Redirect("/auth/signup?discordError=not_member");
                if (!memberResponse.IsSuccessStatusCode)
                    return Redirect("/auth/signup?discordError=guild_config");
            }

            var proof = new Roblox.Website.Pages.Auth.Signup.DiscordSignupProof
            {
                Id = userId,
                Username = username,
                ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(10).ToUnixTimeSeconds()
            };
            var protectedProof = _proofProtector.Protect(JsonSerializer.Serialize(proof));
            Response.Cookies.Append(ProofCookie, protectedProof, new CookieOptions
            {
                HttpOnly = true,
                Secure = IsSecureRequest,
                SameSite = SameSiteMode.Lax,
                Path = "/",
                MaxAge = TimeSpan.FromMinutes(10),
                IsEssential = true
            });

            return Redirect("/auth/signup?discordVerified=1");
        }
        catch
        {
            return Redirect("/auth/signup?discordError=oauth");
        }
    }

    private IActionResult Fail(string message)
    {
        ErrorMessage = message;
        return Page();
    }
}
