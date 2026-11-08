using Microsoft.AspNetCore.Mvc;

namespace Roblox.Website.Pages.Auth;

public class Discord : RobloxPageModel
{
    public IActionResult OnGet()
    {
        return Redirect("/auth/discord/verify");
    }
}
