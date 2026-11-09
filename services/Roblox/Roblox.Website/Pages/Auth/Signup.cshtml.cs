using Microsoft.AspNetCore.Mvc;
using Npgsql;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.AspNetCore.DataProtection;
using System.Text.Json;
using Roblox.Libraries.Captcha;
using Roblox.AbuseDetection.Report;
using Roblox.Dto.Users;
using Roblox.Exceptions;
using Roblox.Logging;
using Roblox.Models.Sessions;
using Roblox.Models.Users;
using Roblox.Services;
using Roblox.Services.App.FeatureFlags;
using Roblox.Services.Exceptions;
using Roblox.Website.Controllers;
using Roblox.Website.WebsiteModels;
using ControllerBase = Roblox.Website.Controllers.ControllerBase;

namespace Roblox.Website.Pages.Auth;

public enum SignupMethod
{
    Public = 0,
    InviteUrl = 1
}

public class Signup : RobloxPageModel
{
    private const string DiscordProofCookie = "temporia_discord_verified";
    private readonly IDataProtector _discordProtector;
    private readonly IDataProtector _signupHandoffProtector;
    private readonly IConfiguration _configuration;

    public Signup(IDataProtectionProvider dataProtectionProvider, IConfiguration configuration)
    {
        _discordProtector = dataProtectionProvider.CreateProtector("Temporia.Discord.Signup.v1");
        _signupHandoffProtector = dataProtectionProvider.CreateProtector("Temporia.Signup.Handoff.v1");
        _configuration = configuration;
    }

    public bool discordEnabled =>
        !string.IsNullOrWhiteSpace(_configuration["Discord:ClientId"]) &&
        !string.IsNullOrWhiteSpace(_configuration["Discord:ClientSecret"]);
    public string discordInviteUrl => _configuration["Discord:InviteUrl"] ?? "";
    public bool discordVerified { get; set; }
    public string? discordUsername { get; set; }
    public string siteKey => Roblox.Configuration.HCaptchaPublicKey;

    [FromForm(Name = "h-captcha-response")]
    public string? hCaptchaResponse { get; set; }

    public sealed class DiscordSignupProof
    {
        public string Id { get; set; } = "";
        public string Username { get; set; } = "";
        public string Email { get; set; } = "";
        public long ExpiresAt { get; set; }
    }

    private sealed class SignupHandoffTicket
    {
        public SignupHandoffTicket() { }
        public string SessionId { get; set; } = "";
        public long UserId { get; set; }
        public long ExpiresAt { get; set; }
    }

    private const string CanonicalFrontendPublicUrl = "https://www.temporia.fun";

    private string GetFrontendPublicUrl()
    {
        var configured = _configuration["FRONTEND_PUBLIC_URL"];
        var value = string.IsNullOrWhiteSpace(configured)
            ? CanonicalFrontendPublicUrl
            : configured.Trim();

        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && !(uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback)) ||
            string.IsNullOrWhiteSpace(uri.Host) ||
            !string.IsNullOrEmpty(uri.UserInfo) ||
            !string.IsNullOrEmpty(uri.Query) ||
            !string.IsNullOrEmpty(uri.Fragment))
        {
            return CanonicalFrontendPublicUrl;
        }

        // Do not send users back to Render's service hostname when that old
        // hostname is still present in FRONTEND_PUBLIC_URL.
        if (uri.Host.Equals("temporia-frontend.onrender.com", StringComparison.OrdinalIgnoreCase))
            return CanonicalFrontendPublicUrl;

        return uri.GetLeftPart(UriPartial.Authority).TrimEnd('/');
    }

    private DiscordSignupProof? ReadDiscordProof()
    {
        if (!HttpContext.Request.Cookies.TryGetValue(DiscordProofCookie, out var protectedProof) ||
            string.IsNullOrWhiteSpace(protectedProof))
        {
            return null;
        }

        try
        {
            var json = _discordProtector.Unprotect(protectedProof);
            var proof = JsonSerializer.Deserialize<DiscordSignupProof>(json);
            if (proof == null || string.IsNullOrWhiteSpace(proof.Id) ||
                string.IsNullOrWhiteSpace(proof.Username) || string.IsNullOrWhiteSpace(proof.Email) ||
                proof.ExpiresAt <= DateTimeOffset.UtcNow.ToUnixTimeSeconds())
            {
                return null;
            }

            return proof;
        }
        catch
        {
            return null;
        }
    }

    [BindProperty]
    public string? username { get; set; }
    [BindProperty]
    public string? password { get; set; }
    [BindProperty(SupportsGet = true)]
    public string? inviteId { get; set; }
    public UserInviteEntry? invite { get; set; }
    public string? inviterUsername { get; set; }
    public string? errorMessage { get; set; }
    public bool signupDisabled { get; set; }

    private void FeatureCheck()
    {
        try
        {
            FeatureFlags.FeatureCheck(FeatureFlag.SignupEnabled);
        }
        catch (RobloxException)
        {
            errorMessage = "Signup is disabled at this time. Try again later.";
            signupDisabled = true;
        }
    }
    
    private async Task SetupInvite()
    {
        if (inviteId != null)
        {
            invite = await services.users.GetInviteById(inviteId);
            if (invite == null)
                return;
            inviterUsername = (await services.users.GetUserById(invite.authorId)).username;
            if (invite.userId != null)
            {
                errorMessage = "This invite has already been used.";
                signupDisabled = true;
            }
        }
    }
    public async Task<IActionResult> OnGet()
    {
        FeatureCheck();
        
        // Keep /auth/signup directly accessible. A valid session should not
        // make this URL bounce to /home; POST still prevents duplicate accounts.

        await SetupInvite();

        var proof = ReadDiscordProof();
        discordVerified = proof != null;
        discordUsername = proof?.Username;
        if (!discordEnabled) signupDisabled = true;

        var discordErrorCode = HttpContext.Request.Query["discordError"].ToString();
        if (!string.IsNullOrWhiteSpace(discordErrorCode))
        {
            errorMessage = discordErrorCode switch
            {
                "not_configured" => "Discord verification is not configured. Please contact the site administrator.",
                "denied" => "Discord verification was cancelled.",
                "state" => "Discord verification expired. Please try again.",
                "email" => "Your Discord account must have a verified email address.",
                "not_member" => "Join the Temporia Discord server before continuing.",
                "guild_config" => "Discord server verification is not configured correctly.",
                _ => "Discord verification failed. Please try again."
            };
        }

        return new PageResult();
    }

    private bool IsGuidValid(string guid)
    {
        return Guid.TryParse(guid, out _);
    }

    private const string InvalidIdMessage = "Invalid invite ID. Please confirm the URL was copied correctly, then try again.";
    
    public async Task<IActionResult> OnPost()
    {
        // A signed-in user is already registered; don't create a duplicate account.
        if (userSession != null)
            return Redirect(GetFrontendPublicUrl() + "/");

        await SetupInvite();

        try
        {
            FeatureFlags.FeatureCheck(FeatureFlag.SignupEnabled);
        }
        catch (RobloxException)
        {
            errorMessage = "Signup is disabled at this time. Try again later.";
            signupDisabled = true;
            return new PageResult();
        }

        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrEmpty(password))
        {
            errorMessage = "Please enter a username and password.";
            return new PageResult();
        }
        username = username.Trim();
        var ip = ControllerBase.GetIP(ControllerBase.GetRequesterIpRaw(HttpContext));

        try
        {
            // Initial cooldown check - to prevent people spamming attempts
            await services.cooldown.CooldownCheck($"signup:step1:" + ip, TimeSpan.FromSeconds(5));
        }
        catch (CooldownException)
        {
            Writer.Info(LogGroup.SignUp, "Sign up failed, cooldown step 1");
            errorMessage = "Too many attempts. Try again in about 5 seconds.";
            return new PageResult();
        }

        var proof = ReadDiscordProof();
        discordVerified = proof != null;
        discordUsername = proof?.Username;
        if (!discordEnabled)
        {
            errorMessage = "Discord verification is not configured on this server. Please contact the site administrator.";
            return new PageResult();
        }
        if (proof == null)
        {
            errorMessage = "Verify your Discord account before creating a Temporia account.";
            return new PageResult();
        }

        if (string.IsNullOrWhiteSpace(hCaptchaResponse) ||
            !await HCaptcha.IsValid(rawIpAddress, hCaptchaResponse))
        {
            errorMessage = "Complete the hCaptcha challenge correctly.";
            return new PageResult();
        }

        var redlockKey = "";
        SignupMethod method = SignupMethod.Public;
        if (inviteId != null)
        {
            Writer.Info(LogGroup.SignUp, "Sign up with invite id");
            FeatureFlags.FeatureCheck(FeatureFlag.InvitesEnabled);
            method = SignupMethod.InviteUrl;
            // validate id
            if (!IsGuidValid(inviteId))
            {
                Writer.Info(LogGroup.SignUp, "Invalid invite guid");
                errorMessage = InvalidIdMessage;
                return new PageResult();
            }
            // validate invite
            var invite = await services.users.GetInviteById(inviteId);
            if (invite == null || invite.userId != null)
            {
                Writer.Info(LogGroup.SignUp, "Invite is null or already used");
                errorMessage = InvalidIdMessage;
                return new PageResult();
            }
            // confirm author wasn't banned
            var authorInfo = await services.users.GetUserById(invite.authorId);
            if (authorInfo.accountStatus != AccountStatus.Ok)
            {
                Writer.Info(LogGroup.SignUp, "Inviter was deleted or banned");
                errorMessage = InvalidIdMessage;
                return new PageResult();
            }
            redlockKey = "SignUpWithInviteId:v1:" + inviteId;
        }
        else
        {
            // Public Temporia registration is serialized per IP and rate-limited below.
            method = SignupMethod.Public;
            redlockKey = "SignUpPublic:v1:" + ip;
        }

        await using var redLock = await Roblox.Services.Cache.redLock.CreateLockAsync(redlockKey, TimeSpan.FromMinutes(5));
        if (!redLock.IsAcquired)
        {
            Writer.Info(LogGroup.SignUp, "Sign up attempt with app or invite failed - redlock");
            errorMessage = "There was a recent attempt to sign up using this key. Try again in a minute.";
            return new PageResult();
        }

        var usernameValid = await services.users.IsUsernameValid(username!);
        if (!usernameValid)
        {
            errorMessage = "Username must be 3-20 characters and may contain only letters, numbers, underscores, and at most one internal space. Hyphens, slashes, periods, and other symbols are not allowed.";
            return Page();
        }

        var nameAvailable = await services.users.IsNameAvailableForSignup(username!);
        if (!nameAvailable)
        {
            errorMessage = "Username is already taken";
            return Page();
        }

        var passwordValid = services.users.IsPasswordValid(password!);
        if (!passwordValid)
        {
            errorMessage = "Password is too simple";
            return Page();
        }

        if (!await UsersAbuse.ShouldAllowCreation(new (ip)))
        {
            errorMessage = "Registration is not available at this time. Try again in a few hours, or contact a staff member.";
            return new PageResult();
        }
        
        // Created user, so add final cooldown
        var signupFinalKey = "signup:step2:" + ip;
        try
        {
            await services.cooldown.CooldownCheck(signupFinalKey, TimeSpan.FromMinutes(5));
        }
        catch (CooldownException)
        {
            errorMessage = "Too many attempts. Try again in about 5 minutes.";
            return new PageResult();
        }

        // Now make the account
        UserId createdUser;
        try
        {
            createdUser = await services.users.CreateUser(
                username!,
                password!,
                Gender.Unknown,
                discordId: proof.Id,
                discordUsername: proof.Username,
                discordEmail: proof.Email);
        }
        catch (PostgresException e) when (
            e.SqlState == PostgresErrorCodes.UniqueViolation &&
            (e.ConstraintName == "uq_temporia_discord_identity_discord_id" ||
             e.ConstraintName == "uq_temporia_discord_identity_email"))
        {
            Writer.Info(LogGroup.SignUp, "Sign up blocked because the Discord ID or verified email is already linked.");
            await services.cooldown.ResetCooldown(signupFinalKey);
            errorMessage = "This Discord account or its verified email is already connected to a Temporia account.";
            return new PageResult();
        }
        catch (Exception e)
        {
            Writer.Info(LogGroup.SignUp, "Account creation failed: {0}", e.ToString());
            await services.cooldown.ResetCooldown(signupFinalKey);
            throw;
        }

        if (method == SignupMethod.InviteUrl)
        {
            await services.users.SetUserInviteId(createdUser.userId, inviteId);
            Roblox.Metrics.UserMetrics.ReportUserSignUpFromInvite();
        }

        HttpContext.Response.Cookies.Delete(DiscordProofCookie, new CookieOptions
        {
            Secure = true,
            HttpOnly = true,
            Path = "/",
            SameSite = SameSiteMode.Lax
        });

        // Create the initial backend session, then hand it to the frontend through
        // a short-lived, protected, one-time ticket. The frontend redeems it through
        // its same-origin API proxy so the HttpOnly cookie is set for the frontend host.
        var sess = await services.users.CreateSession(createdUser.userId);
        var ticket = new SignupHandoffTicket
        {
            SessionId = sess,
            UserId = createdUser.userId,
            ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(2).ToUnixTimeSeconds(),
        };
        var handoffToken = _signupHandoffProtector.Protect(JsonSerializer.Serialize(ticket));
        var completionUrl = GetFrontendPublicUrl() + "/auth/signup-complete#ticket=" +
                            Uri.EscapeDataString(handoffToken);
        return Redirect(completionUrl);
    }
}