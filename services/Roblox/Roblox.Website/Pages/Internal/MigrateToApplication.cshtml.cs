using Microsoft.AspNetCore.Mvc;

namespace Roblox.Website.Pages.Internal;

// Compatibility endpoint for old bookmarks and older Razor markup.
// The application approval flow is retired; requests return to the site.
public class MigrateToApplication : RobloxPageModel
{
    // Retained for compatibility with any build still carrying the old view.
    public string? alert { get; set; }
    public string? errorMessage { get; set; }
    public string? successMessage { get; set; }

    public IActionResult OnGet() => Redirect("/home");

    public IActionResult OnPost() => Redirect("/home");
}
