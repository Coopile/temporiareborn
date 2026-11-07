using Microsoft.AspNetCore.Mvc;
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
    Application = 1,
    InviteUrl
}

public class Signup : RobloxPageModel
{
    private const string DiscordProofCookie = "temporia_discord_verified";
    private readonly IDataProtector _discordProtector;
    private readonly IConfiguration _configuration;

    public Signup(IDataProtectionProvider dataProtectionProvider, IConfiguration configuration)
    {
        _discordProtector = dataProtectionProvider.CreateProtector("Temporia.Discord.Signup.v1");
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
        public long ExpiresAt { get; set; }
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
                string.IsNullOrWhiteSpace(proof.Username) ||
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
    public string? applicationId { get; set; }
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
        
        // Signed-in users visiting the public signup URL should return to the site root.
        // Use an absolute-root redirect so the browser cannot resolve it under /auth/.
        if (userSession != null && string.IsNullOrEmpty(applicationId) && string.IsNullOrEmpty(inviteId))
        {
            return new RedirectResult("/");
        }

        if (userSession != null && applicationId is {Length: <= 128 and > 1})
        {
            var alreadyApproved = await services.users.IsUserApproved(userSession.userId);
            if (!alreadyApproved)
                await services.users.SetApplicationUserIdByJoinId(applicationId, userSession.userId);
            return new RedirectResult("/");
        }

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

    private const string InvalidIdMessage = "Invalid application or invite ID. Please confirm the URL was copy and pasted correctly, then try again.";
    private const string ExpiredApplicationMessage = "For security reasons, this application has been expired. Please create a new application and try again.";
    
    public async Task<IActionResult> OnPost()
    {
        // Public registration is allowed; application and invite links retain their existing checks.
        await SetupInvite();

        if (userSession != null && string.IsNullOrEmpty(applicationId) && string.IsNullOrEmpty(inviteId))
        {
            return new RedirectResult("/home");
        }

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
        if (applicationId != null)
        {
            Writer.Info(LogGroup.SignUp, "Sign up has application id");
            FeatureFlags.FeatureCheck(FeatureFlag.ApplicationsEnabled);
            method = SignupMethod.Application;
            // validate id
            if (!IsGuidValid(applicationId))
            {
                Writer.Info(LogGroup.SignUp, "Invalid application guid");
                errorMessage = InvalidIdMessage;
                return new PageResult();
            }
            // validate app
            var redeemable = await services.users.CanRedeemApplication(applicationId);
            if (redeemable != ApplicationRedemptionFailureReason.Ok)
            {
                Writer.Info(LogGroup.SignUp, "Cannot redeem app: {0}", redeemable);
                errorMessage = redeemable == ApplicationRedemptionFailureReason.Expired ? ExpiredApplicationMessage : InvalidIdMessage;
                return new PageResult();
            }

            redlockKey = "SignUpWithApplicationId:v1:" + applicationId;
        }
        else if (inviteId != null)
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
            createdUser =
                await services.users.CreateUser(username!, password!, Gender.Unknown);
        }
        catch (Exception e)
        {
            Writer.Info(LogGroup.SignUp, "Account creation failed: {0}", e.ToString());
            await services.cooldown.ResetCooldown(signupFinalKey);
            throw;
        }

        if (method == SignupMethod.Application)
        {
            // Application
            await services.users.SetApplicationUserIdByJoinId(applicationId, createdUser.userId);
            Roblox.Metrics.UserMetrics.ReportUserSignUpFromApplication();
        }
        else if (method == SignupMethod.InviteUrl)
        {
            // Invite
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

        var sess = await services.users.CreateSession(createdUser.userId);
        var sessionCookie = Roblox.Website.Middleware.SessionMiddleware.CreateJwt(new Middleware.JwtEntry()
        {
            sessionId = sess,
            createdAt = DateTimeOffset.Now.ToUnixTimeSeconds(),
        });
        HttpContext.Response.Cookies.Append(Middleware.SessionMiddleware.CookieName, sessionCookie, new CookieOptions()
        {
            Secure = true,
            HttpOnly = true,
            Expires = DateTimeOffset.Now.Add(TimeSpan.FromDays(364)),
            IsEssential = true,
            Path = "/",
            SameSite = SameSiteMode.Lax,
        });
        return Redirect("/home");
    }
}