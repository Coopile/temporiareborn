using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Roblox.Website.Pages.Auth;

public class Application : RobloxPageModel
{
    public IActionResult OnGet()
    {
        return Redirect("/auth/signup");
    }

    public IActionResult OnPost()
    {
        return Redirect("/auth/signup");
    }
}
