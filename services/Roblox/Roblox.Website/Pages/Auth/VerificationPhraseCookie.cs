namespace Roblox.Website.Pages.Auth;

// JWT payload used by ApplicationWebsiteService to persist a short-lived
// application verification phrase in the browser cookie.
public class VerificationPhraseCookie
{
    public string phrase { get; set; } = string.Empty;
    public DateTime createdAt { get; set; }
}
