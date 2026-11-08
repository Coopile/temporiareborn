using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Roblox.Exceptions;
using Roblox.Models.Sessions;
using Roblox.Models.Users;
using Roblox.Services;
using Roblox.Services.App.FeatureFlags;
using Roblox.Services.Exceptions;
using Roblox.Website.WebsiteModels;
using Roblox.Website.WebsiteModels.Authentication;
using BadRequestException = Roblox.Exceptions.BadRequestException;
using ServiceProvider = Microsoft.Extensions.DependencyInjection.ServiceProvider;

namespace Roblox.Website.Controllers;

[ApiController]
[Route("/apisite/auth/v2")]
public class AuthenticationControllerV2 : ControllerBase
{
    private readonly IDataProtector _signupHandoffProtector;

    public AuthenticationControllerV2(IDataProtectionProvider dataProtectionProvider)
    {
        _signupHandoffProtector = dataProtectionProvider.CreateProtector("Temporia.Signup.Handoff.v1");
    }

    public sealed class SignupHandoffRedeemRequest
    {
        [Required]
        public string token { get; set; } = "";
    }

    private sealed class SignupHandoffTicket
    {
        public SignupHandoffTicket() { }
        public string SessionId { get; set; } = "";
        public long UserId { get; set; }
        public long ExpiresAt { get; set; }
    }

    [HttpPost("signup/handoff/redeem")]
    public async Task<IActionResult> RedeemSignupHandoff([Required, FromBody] SignupHandoffRedeemRequest request)
    {
        SignupHandoffTicket? ticket;
        try
        {
            ticket = JsonSerializer.Deserialize<SignupHandoffTicket>(_signupHandoffProtector.Unprotect(request.token));
        }
        catch
        {
            throw new ForbiddenException(1, "Signup sign-in link is invalid or expired. Please sign in again.");
        }

        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (ticket == null || string.IsNullOrWhiteSpace(ticket.SessionId) ||
            ticket.UserId <= 0 || ticket.ExpiresAt <= now || ticket.ExpiresAt > now + 180)
        {
            throw new ForbiddenException(1, "Signup sign-in link is invalid or expired. Please sign in again.");
        }

        // Serialize redemption and invalidate the original session so the handoff
        // token cannot be replayed after a successful exchange.
        await using var handoffLock = await Roblox.Services.Cache.redLock.CreateLockAsync(
            "SignupHandoff:v1:" + ticket.SessionId, TimeSpan.FromSeconds(30));
        if (!handoffLock.IsAcquired)
        {
            throw new ForbiddenException(1, "Signup sign-in is already being completed. Please try signing in.");
        }

        try
        {
            var originalSession = await services.users.GetSessionById(ticket.SessionId);
            if (originalSession.userId != ticket.UserId)
                throw new ForbiddenException(1, "Signup sign-in link is invalid or expired. Please sign in again.");
        }
        catch (RecordNotFoundException)
        {
            throw new ForbiddenException(1, "Signup sign-in link has already been used. Please sign in.");
        }

        var userInfo = await services.users.GetUserById(ticket.UserId);
        if (userInfo.accountStatus != AccountStatus.Ok)
            throw new ForbiddenException(1, "This account cannot sign in right now.");

        var newSessionId = await services.users.CreateSession(ticket.UserId);
        await services.users.DeleteSession(ticket.SessionId);
        using (var sessionCache = Roblox.Services.ServiceProvider.GetOrCreate<UserSessionsCache>())
        {
            sessionCache.Remove(ticket.SessionId);
        }

        var sessionCookie = Roblox.Website.Middleware.SessionMiddleware.CreateJwt(new Middleware.JwtEntry
        {
            sessionId = newSessionId,
            createdAt = now,
        });
        HttpContext.Response.Cookies.Append(Middleware.SessionMiddleware.CookieName, sessionCookie, new CookieOptions
        {
            Secure = true,
            HttpOnly = true,
            Expires = DateTimeOffset.UtcNow.AddDays(364),
            IsEssential = true,
            Path = "/",
            SameSite = SameSiteMode.Lax,
        });

        return Ok(new { success = true });
    }

    [HttpGet("metadata")]
    public dynamic GetMetadata()
    {
        return new
        {
            cookieLawNoticeTimeout = 20 * 1000,
        };
    }

    [HttpGet("passwords/current-status")]
    public dynamic GetPasswordStatus()
    {
        return new
        {
            valid = true,
        };
    }

    [HttpPost("user/passwords/change")]
    public async Task ChangePassword([Required, FromBody] ChangePasswordRequest request)
    {
        FeatureFlags.FeatureCheck(FeatureFlag.ChangePasswordEnabled);
        var passwordOk = services.users.IsPasswordValid(request.newPassword);
        if (!passwordOk)
        {
            throw new BadRequestException(0, "Invalid password");
        }
        // Pass cooldown check
        if (!await services.cooldown.TryCooldownCheck("change password " + safeUserSession.userId,
                TimeSpan.FromMinutes(1)))
            throw new RobloxException(429, 0, "TooManyRequests");
        // Verify password
        var correctPass = await services.users.VerifyPassword(safeUserSession.userId, request.currentPassword);
        if (!correctPass)
        {
            throw new BadRequestException(8, "Password does not match");
        }
        // We can update the user's password now
        await services.users.UpdatePassword(safeUserSession.userId, request.newPassword);
    }

    [HttpPost("logout")]
    public async Task Logout()
    {
        await services.users.DeleteSession(safeUserSession.sessionId);
        using var sessCache = Roblox.Services.ServiceProvider.GetOrCreate<UserSessionsCache>();
        sessCache.Remove(safeUserSession.sessionId);
        HttpContext.Response.Cookies.Delete(Middleware.SessionMiddleware.CookieName);
    }

    private async Task CreateSessionAndSetCookie(long userId)
    {
        var sess = await services.users.CreateSession(userId);
        var sessionCookie = Roblox.Website.Middleware.SessionMiddleware.CreateJwt(new Middleware.JwtEntry()
        {
            sessionId = sess,
            createdAt = DateTimeOffset.Now.ToUnixTimeSeconds(),
        });
        HttpContext.Response.Cookies.Append(Middleware.SessionMiddleware.CookieName, sessionCookie, new CookieOptions()
        {
            Secure = true,
            Expires = DateTimeOffset.Now.Add(TimeSpan.FromDays(364)),
            IsEssential = true,
            HttpOnly = true,
            Path = "/",
            SameSite = SameSiteMode.Lax,
        });
    }

    [HttpPost("login")]
    public async Task Login([Required, FromBody] LoginRequest request)
    {
        FeatureFlags.FeatureCheck(FeatureFlag.LoginEnabled);
        if (request.ctype != "username")
        {
            throw new BadRequestException(0, "Login type is not supported.");
        }

        if (string.IsNullOrWhiteSpace(request.cvalue))
        {
            throw new BadRequestException(0, "Enter your username.");
        }

        if (string.IsNullOrEmpty(request.password))
        {
            throw new BadRequestException(0, "Enter your password.");
        }

        long userId;
        try
        {
            userId = await services.users.GetUserIdFromUsername(request.cvalue.Trim());
        }
        catch (RecordNotFoundException)
        {
            throw new ForbiddenException(1, "No account exists with that username.");
        }

        bool passwordOk;
        try
        {
            passwordOk = await services.users.VerifyPassword(userId, request.password);
        }
        catch (RecordNotFoundException)
        {
            throw new ForbiddenException(1, "This account does not have a usable password. Use Forgot password to reset it.");
        }

        if (!passwordOk)
        {
            throw new ForbiddenException(1, "An account exists with that username, but the password is incorrect.");
        }

        var userInfo = await services.users.GetUserById(userId);
        if (userInfo.accountStatus == AccountStatus.MustValidateEmail)
        {
            throw new ForbiddenException(2, "Verify your email address before signing in.");
        }

        await CreateSessionAndSetCookie(userId);
    }

    [HttpPost("signup")]
    public Task<SignupResponse> Signup([Required] SignUpRequest request)
    {
        // Public registration must go through the Discord-verified Razor signup
        // flow. Keep this legacy API endpoint disabled so it cannot bypass it.
        throw new RobloxException(503, 0, "Service temporarily unavailable");
    }

    [HttpPost("logoutfromallsessionsandreauthenticate")]
    public async Task LogoutFromAllSessionsAndReAuthenticate()
    {
        // We don't actually re authenticate (for security).
        await services.users.ExpireAllSessions(safeUserSession.userId);
        // remove current session immediately
        using var sessCache = Roblox.Services.ServiceProvider.GetOrCreate<UserSessionsCache>();
        sessCache.Remove(safeUserSession.sessionId);
    }
}