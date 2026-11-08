using Microsoft.AspNetCore.Mvc;

namespace Roblox.Website.Pages.Internal;

// Kept as a compatibility endpoint for old bookmarks. The application
// approval flow has been retired; existing users simply return to the site.
public class MigrateToApplication : RobloxPageModel
{
    public IActionResult OnGet() => Redirect("/home");

    public IActionResult OnPost() => Redirect("/home");
}
